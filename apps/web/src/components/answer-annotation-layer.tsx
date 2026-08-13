"use client";

import type { AnswerAnnotation } from "@bujhchi/contracts";
import { useRef, useState } from "react";

type Tool = "none" | "pen" | "text";

export function AnswerAnnotationLayer({ src, alt, page, annotations, tool = "none", onChange }: {
  src: string;
  alt: string;
  page: number;
  annotations: AnswerAnnotation[];
  tool?: Tool;
  onChange?: (annotations: AnswerAnnotation[]) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [stroke, setStroke] = useState<Array<{ x: number; y: number }>>([]);
  const pageAnnotations = annotations.filter((item) => item.page === page);

  function point(event: React.PointerEvent) {
    const rect = box.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)), y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) };
  }

  function down(event: React.PointerEvent) {
    if (!onChange || tool === "none") return;
    if (tool === "text") {
      const text = window.prompt("Annotation comment")?.trim();
      if (text) onChange([...annotations, { id: crypto.randomUUID(), type: "text", page, ...point(event), text }]);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    setStroke([point(event)]);
  }

  function move(event: React.PointerEvent) {
    if (tool === "pen" && stroke.length) setStroke((current) => [...current, point(event)]);
  }

  function up() {
    if (!onChange || stroke.length < 2) { setStroke([]); return; }
    onChange([...annotations, { id: crypto.randomUUID(), type: "pen", page, points: stroke }]);
    setStroke([]);
  }

  return (
    <div ref={box} className="answer-annotation-page">
      <img src={src} alt={alt} />
      <svg className={`answer-annotation-overlay ${tool !== "none" ? "is-editing" : ""}`} viewBox="0 0 1000 1000" preserveAspectRatio="none" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setStroke([])}>
        {pageAnnotations.map((item) => item.type === "pen"
          ? <polyline key={item.id} points={item.points.map((p) => `${p.x * 1000},${p.y * 1000}`).join(" ")} />
          : <g key={item.id} transform={`translate(${item.x * 1000} ${item.y * 1000})`}><circle r="16" /><text x="24" y="8">{item.text}</text></g>)}
        {stroke.length > 1 ? <polyline points={stroke.map((p) => `${p.x * 1000},${p.y * 1000}`).join(" ")} /> : null}
      </svg>
    </div>
  );
}
