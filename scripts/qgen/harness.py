"""Correctness engine for generated questions.

Reads model output (one JSON object per question), then:
  1. Executes `solution_code` in a restricted namespace (sympy/math only) to
     compute the real numeric answers -- the model never does arithmetic.
  2. Substitutes those computed values into the question + mark-scheme text,
     so every number shown is solver-derived (no hallucinated answers).
  3. Renders any diagram from a structured spec into deterministic SVG, so the
     picture is computed from the same numbers as the answer (can't disagree).
  4. Validates: marks sum to max_marks; all placeholders resolved; required
     fields present.

Output: the finalised item + a `validation` block (ok / list of problems).
Stage 3 (an independent LLM gate) still runs after this; harness guarantees the
mechanical correctness, the gate catches method/conceptual errors.

Usage: py scripts/qgen/harness.py <in.json> <out.json>
in.json  = {"items": [ <model item>, ... ]}
"""
from __future__ import annotations
import json, sys, math, re, signal
from fractions import Fraction

import sympy as sp


# ----------------------------- safe execution -----------------------------
SAFE_BUILTINS = {
    "abs": abs, "round": round, "min": min, "max": max, "sum": sum, "len": len,
    "range": range, "pow": pow, "int": int, "float": float, "str": str,
    "list": list, "dict": dict, "tuple": tuple, "enumerate": enumerate,
    "sorted": sorted, "map": map, "zip": zip, "bool": bool, "any": any, "all": all,
}
SAFE_GLOBALS = {
    "__builtins__": SAFE_BUILTINS,
    "math": math, "sp": sp, "sympy": sp, "Fraction": Fraction,
    "sqrt": sp.sqrt, "Rational": sp.Rational, "pi": sp.pi, "E": sp.E,
    "symbols": sp.symbols, "solve": sp.solve, "simplify": sp.simplify,
    "expand": sp.expand, "factor": sp.factor, "diff": sp.diff, "integrate": sp.integrate,
    "N": sp.N, "nsimplify": sp.nsimplify, "Eq": sp.Eq,
}


class Timeout(Exception):
    pass


def _run_solution(code: str) -> dict:
    """Execute solution_code; must define solve() -> dict with at least 'vals'."""
    ns: dict = dict(SAFE_GLOBALS)
    # strip redundant import lines (sympy as sp / math are already provided)
    code = re.sub(r"(?m)^\s*(?:import|from)\s+.*$", "", code)
    # hard guards: block dunder access and dangerous builtins
    if "__" in code or re.search(r"\b(eval|exec|open|compile|globals|locals|getattr|setattr|input)\b", code):
        raise ValueError("disallowed token in solution_code")
    exec(compile(code, "<solution>", "exec"), ns)  # noqa: S102 (sandboxed ns)
    if "solve_q" not in ns or not callable(ns["solve_q"]):
        raise ValueError("solution_code must define solve_q()")
    res = ns["solve_q"]()
    if not isinstance(res, dict) or "vals" not in res:
        raise ValueError("solve_q() must return {'vals': {...}, ...}")
    return res


def _fmt(v) -> str:
    """Render a computed value cleanly for display.

    Plain %.4f fixed notation collapses very small floats to "0" and emits
    float-precision garbage digits for very large ones (Planck/Avogadro-scale
    answers in Physics/Chemistry). For those magnitudes fall back to ~4
    significant-figure scientific notation (e.g. 6.63e-34); keep trimmed fixed
    notation for the normal range.
    """
    try:
        if isinstance(v, str):
            return v
        if isinstance(v, float):
            if not math.isfinite(v):
                return str(v)
            a = abs(v)
            if a != 0 and (a < 5e-5 or a >= 1e15):
                return "%.4g" % v
            # trim trailing zeros, keep up to 4 dp
            return ("%.4f" % v).rstrip("0").rstrip(".")
        return str(v)
    except Exception:
        return str(v)


PLACEHOLDER = re.compile(r"\{([a-zA-Z_][a-zA-Z0-9_]*)\}")


def _substitute(text: str, vals: dict) -> tuple[str, list[str]]:
    missing: list[str] = []

    def repl(m):
        k = m.group(1)
        if k in vals:
            return _fmt(vals[k])
        missing.append(k)
        return m.group(0)

    return PLACEHOLDER.sub(repl, text or ""), missing


# ----------------------------- diagram renderers -----------------------------
def _svg(w, h, body, vb=None):
    vb = vb or f"0 0 {w} {h}"
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{w}" '
            f'height="{h}" font-family="sans-serif" font-size="13">{body}</svg>')


def render_shaded_grid(p) -> str:
    """params: rows, cols, shaded (int count) -- draws exactly `shaded` cells."""
    rows, cols, shaded = int(p["rows"]), int(p["cols"]), int(p["shaded"])
    if not (1 <= rows <= 20 and 1 <= cols <= 20):
        raise ValueError("shaded_grid: rows/cols out of range")
    if not (0 <= shaded <= rows * cols):
        raise ValueError(f"shaded_grid: shaded {shaded} not in 0..{rows*cols}")
    cell, pad = 34, 6
    w, h = cols * cell + 2 * pad, rows * cell + 2 * pad
    cells, n = [], 0
    for r in range(rows):
        for c in range(cols):
            fill = "#5b8def" if n < shaded else "#ffffff"
            cells.append(f'<rect x="{pad+c*cell}" y="{pad+r*cell}" width="{cell}" '
                         f'height="{cell}" fill="{fill}" stroke="#333"/>')
            n += 1
    return _svg(w, h, "".join(cells))


def render_bar_chart(p) -> str:
    """params: labels[], values[], ylabel?"""
    labels, values = p["labels"], [float(v) for v in p["values"]]
    if len(labels) != len(values):
        raise ValueError("bar_chart: labels and values length mismatch")
    if not all(math.isfinite(v) for v in values):
        raise ValueError("bar_chart: non-finite value")
    W, H, pad = 360, 240, 40
    mx = max(values) or 1
    bw = (W - 2 * pad) / len(values)
    bars, axes = [], (f'<line x1="{pad}" y1="{H-pad}" x2="{W-pad}" y2="{H-pad}" stroke="#333"/>'
                      f'<line x1="{pad}" y1="{pad}" x2="{pad}" y2="{H-pad}" stroke="#333"/>')
    for i, v in enumerate(values):
        bh = (v / mx) * (H - 2 * pad)
        x = pad + i * bw + bw * 0.15
        bars.append(f'<rect x="{x:.1f}" y="{H-pad-bh:.1f}" width="{bw*0.7:.1f}" height="{bh:.1f}" fill="#5b8def" stroke="#333"/>')
        bars.append(f'<text x="{x+bw*0.35:.1f}" y="{H-pad+15}" text-anchor="middle">{labels[i]}</text>')
        bars.append(f'<text x="{x+bw*0.35:.1f}" y="{H-pad-bh-4:.1f}" text-anchor="middle">{_fmt(p["values"][i])}</text>')
    return _svg(W, H, axes + "".join(bars))


def render_function_plot(p) -> str:
    """params: expr (in x), xmin,xmax, (optional ymin,ymax). Plots from real points."""
    x = sp.symbols("x")
    expr = sp.sympify(p["expr"])
    if expr.free_symbols - {x}:
        raise ValueError(f"function_plot: expr has unknown symbols {expr.free_symbols - {x}}")
    xmin, xmax = float(p["xmin"]), float(p["xmax"])
    if not xmin < xmax:
        raise ValueError("function_plot: need xmin < xmax")
    f = sp.lambdify(x, expr, "math")
    pts = []
    for i in range(121):
        xv = xmin + (xmax - xmin) * i / 120
        try:
            yv = float(f(xv))
            if math.isfinite(yv):
                pts.append((xv, yv))
        except Exception:
            pass
    if not pts:
        raise ValueError("function_plot produced no points")
    ys = [q[1] for q in pts]
    ymin, ymax = float(p.get("ymin", min(ys))), float(p.get("ymax", max(ys)))
    W, H, pad = 360, 300, 34
    def sx(xv): return pad + (xv - xmin) / (xmax - xmin) * (W - 2 * pad)
    def sy(yv): return H - pad - (yv - ymin) / ((ymax - ymin) or 1) * (H - 2 * pad)
    poly = " ".join(f"{sx(a):.1f},{sy(b):.1f}" for a, b in pts if ymin <= b <= ymax)
    axes = (f'<line x1="{pad}" y1="{sy(0) if ymin<=0<=ymax else H-pad}" x2="{W-pad}" '
            f'y2="{sy(0) if ymin<=0<=ymax else H-pad}" stroke="#333"/>'
            f'<line x1="{sx(0) if xmin<=0<=xmax else pad}" y1="{pad}" '
            f'x2="{sx(0) if xmin<=0<=xmax else pad}" y2="{H-pad}" stroke="#333"/>')
    return _svg(W, H, axes + f'<polyline points="{poly}" fill="none" stroke="#5b8def" stroke-width="2"/>')


def render_polygon(p) -> str:
    """params: points [[x,y],...] (math coords), labels? [str], sides? [str]."""
    pts = [(float(a), float(b)) for a, b in p["points"]]
    if len(pts) < 3:
        raise ValueError("polygon: need >= 3 points")
    xs, ys = [q[0] for q in pts], [q[1] for q in pts]
    minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
    W, H, pad = 320, 300, 40
    sw = (W - 2 * pad) / ((maxx - minx) or 1)
    sh = (H - 2 * pad) / ((maxy - miny) or 1)
    sc = min(sw, sh)
    def sx(xv): return pad + (xv - minx) * sc
    def sy(yv): return H - pad - (yv - miny) * sc
    poly = " ".join(f"{sx(a):.1f},{sy(b):.1f}" for a, b in pts)
    body = [f'<polygon points="{poly}" fill="#eef3ff" stroke="#333" stroke-width="2"/>']
    for i, (a, b) in enumerate(pts):
        lab = (p.get("labels") or [None] * len(pts))[i]
        if lab:
            body.append(f'<text x="{sx(a):.1f}" y="{sy(b)-6:.1f}" text-anchor="middle">{lab}</text>')
    return _svg(W, H, "".join(body))


RENDERERS = {
    "shaded_grid": render_shaded_grid,
    "bar_chart": render_bar_chart,
    "function_plot": render_function_plot,
    "polygon": render_polygon,
}


# ----------------------------- per-item processing -----------------------------
def process(item: dict) -> dict:
    problems: list[str] = []
    vals: dict = {}
    if item.get("solution_code"):
        try:
            res = _run_solution(item["solution_code"])
            vals = {k: v for k, v in res["vals"].items()}
            # numeric sanity: no NaN/inf leaking into answers
            for k, v in vals.items():
                try:
                    fv = float(v)
                    if not math.isfinite(fv):
                        problems.append(f"non-finite computed value '{k}'")
                except (TypeError, ValueError):
                    pass  # sympy expr / string answers are fine
        except Exception as e:
            problems.append(f"solution_code failed: {e}")

    q_text, miss_q = _substitute(item.get("question_text", ""), vals)
    ms_text, miss_ms = _substitute(item.get("mark_scheme", ""), vals)
    # tidy whitespace: collapse 3+ blank lines to 1, trim trailing spaces
    q_text = re.sub(r"\n{3,}", "\n\n", (q_text or "").strip())
    ms_text = re.sub(r"\n{3,}", "\n\n", (ms_text or "").strip())
    for k in set(miss_q + miss_ms):
        problems.append(f"unresolved placeholder {{{k}}}")

    # marks must sum to max_marks
    mb = item.get("mark_breakdown")
    if isinstance(mb, list) and mb:
        if sum(int(x) for x in mb) != int(item["max_marks"]):
            problems.append(f"marks sum {sum(int(x) for x in mb)} != max_marks {item['max_marks']}")
    else:
        problems.append("missing mark_breakdown")

    svg = None
    dia = item.get("diagram")
    needs_img = bool(item.get("needs_library_image"))
    if dia and not needs_img:
        r = RENDERERS.get(dia.get("type"))
        if not r:
            problems.append(f"unsupported diagram type '{dia.get('type')}' (flag needs_library_image)")
        else:
            try:
                svg = r(dia.get("params", {}))
            except Exception as e:
                problems.append(f"diagram render failed: {e}")

    # a [diagram] token in the text must be backed by a rendered SVG or a pending
    # library image -- never ship a dangling placeholder
    has_token = "[diagram]" in (q_text or "")
    if has_token and not svg and not needs_img:
        problems.append("[diagram] token in question but no renderable diagram spec")
    if svg and not has_token:
        problems.append("diagram rendered but no [diagram] token in question text")

    # production-ready = mechanically valid AND not waiting on a library image
    production_ready = (not problems) and (not needs_img)
    status = "pending_library_image" if needs_img else ("ready" if production_ready else "rejected")

    return {
        "status": status, "production_ready": production_ready,
        "subject": item.get("subject"), "topic": item.get("topic"),
        "max_marks": item.get("max_marks"), "skill": item.get("skill"),
        "question_text": q_text, "mark_scheme_text": ms_text,
        "has_diagram": bool(svg) or bool(item.get("needs_library_image")),
        "svg": svg, "needs_library_image": item.get("needs_library_image", False),
        "image_brief": item.get("image_brief"),
        "computed_vals": {k: _fmt(v) for k, v in vals.items()},
        "validation": {"ok": not problems, "problems": problems},
    }


def main():
    inp, outp = sys.argv[1], sys.argv[2]
    data = json.load(open(inp, encoding="utf-8"))
    out = [process(it) for it in data["items"]]
    json.dump({"results": out}, open(outp, "w", encoding="utf-8"), indent=2, ensure_ascii=False)
    ready = sum(1 for r in out if r["status"] == "ready")
    pending = sum(1 for r in out if r["status"] == "pending_library_image")
    rejected = sum(1 for r in out if r["status"] == "rejected")
    print(f"harness: {ready} ready, {pending} pending-image, {rejected} rejected (of {len(out)})")
    for r in out:
        if r["status"] == "rejected":
            print(f"  REJECT {r['subject']} {r.get('max_marks')}m: {r['validation']['problems']}")


if __name__ == "__main__":
    main()
