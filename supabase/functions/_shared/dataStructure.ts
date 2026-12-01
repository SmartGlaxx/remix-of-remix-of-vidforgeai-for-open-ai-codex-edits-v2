export function dataStructure(brief:string) {
  if (/\b(compare|comparison|versus|vs\.?)\b/i.test(brief) && /budget|rent|buy|expense|categor/i.test(brief))
    return "Use category comparison charts with paired expenses and signed deltas. Omit block operations. Identify hypothetical amounts and compare equal total budgets.";
  return "Select categorical comparison charts or cumulative operations according to the question.";
}
