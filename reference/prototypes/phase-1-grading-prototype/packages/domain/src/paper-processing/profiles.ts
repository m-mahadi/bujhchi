import type { SubjectProfile, SubjectProfileId } from "./types.js";

export const subjectProfiles: Record<SubjectProfileId, SubjectProfile> = {
  bangla_4ba0_paper1: {
    id: "bangla_4ba0_paper1",
    label: "Bangla Paper 1",
    paperCode: "4BA0/01",
    expectedLanguage: "Bangla and English where required",
    totalMarks: 100,
    commonMarkingModes: ["exact_short_answer", "levels_based_response"],
    sourceBookletContextMayBeNeeded: false,
    diagramsOrFormulaeCommon: false,
    methodMarksMatter: false,
    exactAnswersAndRoundingMatter: false,
    knownExtractionRisks: ["Bengali script OCR can be noisy", "translation and writing bands need descriptor evidence"]
  },
  english_4eb1_paper1: {
    id: "english_4eb1_paper1",
    label: "English Language B Paper 1",
    paperCode: "4EB1/01",
    expectedLanguage: "English",
    totalMarks: 100,
    commonMarkingModes: ["exact_short_answer", "levels_based_response"],
    sourceBookletContextMayBeNeeded: true,
    diagramsOrFormulaeCommon: false,
    methodMarksMatter: false,
    exactAnswersAndRoundingMatter: false,
    knownExtractionRisks: ["source booklet context may be required", "AO band descriptors need adjacent-band uncertainty"]
  },
  maths_b_4mb1_paper1: {
    id: "maths_b_4mb1_paper1",
    label: "Mathematics B Paper 1",
    paperCode: "4MB1/01",
    expectedLanguage: "English",
    totalMarks: 100,
    commonMarkingModes: ["math_method_marks"],
    sourceBookletContextMayBeNeeded: false,
    diagramsOrFormulaeCommon: true,
    methodMarksMatter: true,
    exactAnswersAndRoundingMatter: true,
    knownExtractionRisks: ["formula glyphs and diagrams may not extract as text", "working and follow-through matter"]
  },
  physics_4ph1_1p: {
    id: "physics_4ph1_1p",
    label: "Physics Paper 1P",
    paperCode: "4PH1/1P",
    expectedLanguage: "English",
    totalMarks: 110,
    commonMarkingModes: ["exact_short_answer", "science_point_marks"],
    sourceBookletContextMayBeNeeded: false,
    diagramsOrFormulaeCommon: true,
    methodMarksMatter: true,
    exactAnswersAndRoundingMatter: true,
    knownExtractionRisks: ["units, powers of ten, graphs, and diagrams need visual evidence"]
  },
  further_pure_4pm1_paper1: {
    id: "further_pure_4pm1_paper1",
    label: "Further Pure Maths Paper 1",
    paperCode: "4PM1/01",
    expectedLanguage: "English",
    totalMarks: 100,
    commonMarkingModes: ["math_method_marks"],
    sourceBookletContextMayBeNeeded: false,
    diagramsOrFormulaeCommon: true,
    methodMarksMatter: true,
    exactAnswersAndRoundingMatter: true,
    knownExtractionRisks: ["long algebra/calculus working and alternate methods need visual grading"]
  }
};

export function getSubjectProfile(id: SubjectProfileId): SubjectProfile {
  return subjectProfiles[id];
}
