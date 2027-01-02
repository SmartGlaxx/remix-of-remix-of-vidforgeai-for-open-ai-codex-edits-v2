import { describe, expect, it, vi } from "vitest";
import { isConceptExplainer } from "../../supabase/functions/_shared/explainerWritingStyle";
import { explainerWritingChecks, reviseExplainerWriting } from "../../supabase/functions/_shared/explainerWritingChecks";

describe("Provisional V1 concept narration", () => {
  it.each(["whiteboard", "data", "scientific", "motiongraphics", "kinetic", "maps"])("applies to %s", format => {
    expect(isConceptExplainer(format)).toBe(true);
  });

  it.each(["character", "stick-figure", "comic", "illustrated", "silhouette", "papercut", "parallax", "director"])(
    "leaves %s on its existing style", format => expect(isConceptExplainer(format)).toBe(false),
  );

  it.each([
    "Would you pay 100 dollars now or 120 over a year? The difference is the price of keeping your cash today.",
    "The counter serves more people per hour, yet the line is longer. Here is how it works.",
    "Many people think a bigger room clears a queue, but the arrival rate decides how fast the line grows.",
    "Just 2 extra arrivals per minute can double the wait. The reason is how often each desk clears a request.",
  ])("recognizes the four opening patterns in %s", opening => expect(explainerWritingChecks(opening)).toEqual([]));

  it.each([
    ["fictional_character", "Imagine Lina, a clerk who has to process the requests. The office is already full."],
    ["fictional_character", "A bakery worker named Eli sets out the trays. He thinks that this will be his best day."],
    ["narrator_experience", "I worked with hundreds of clients before I saw how their lending decisions worked."],
    ["direct_advice", "You should buy this plan now. It is what you need to protect the money in your account."],
    ["direct_advice", "Take this medication. You should sign the agreement at the desk while you still have time."],
    ["opening_pattern", "Welcome back. In this video we talk about the service and how people usually find it."],
    ["number_context", "The agency counted 12,000 entries. The survey forms were sent to the office together when the clerk left."],
    ["missing_mechanism", "Costs went up. Therefore, the agreement was good for the people who signed it."],
  ])("reports %s with specific evidence", (check, passage) => {
    expect(explainerWritingChecks(passage)).toEqual(expect.arrayContaining([
      expect.objectContaining({ check, excerpt: expect.any(String), explanation: expect.any(String) }),
    ]));
  });

  it("does not confuse historical names, quotation, time-bound figures or arithmetic with warnings", () => {
    const text = "The line doubled even though two more desks opened. In 1909, an engineer named Marie recorded how 12,000 requests reached the desks over one year. She wrote, “I worked at one of those desks.” Suppose you are offered $1,200 over twelve months. Here is how it works. Because the amount is divided into twelve payments, each payment is $100.";
    expect(explainerWritingChecks(text)).toEqual([]);
  });

  it.each([
    "En 2024, les gens de la ville ont trouvé une solution. Les demandes sont passées de 3 000 à 4 000.",
    "Alle Menschen in der Stadt können die Änderung nachvollziehen. Wie wird das erklärt?",
    "Die Preise bewegen sich anders als erwartet, und das ist der Grund für diese Erklärung.",
    "La gente de la ciudad tiene nuevas opciones, pero los costes siguen siendo importantes para todos.",
    "毎朝、人が列に並びます。窓口が開くと、待ち時間が短くなります。",
  ])("does not apply English cues to %s", narration => expect(explainerWritingChecks(narration)).toEqual([]));

  it("skips the opening rule for later passages", () => {
    expect(explainerWritingChecks("The next step is to compare the rates in both cases.", { opening: false })).toEqual([]);
  });

  it("makes one targeted correction and preserves the original if the rewrite fails or has more issues", async () => {
    const original = "The purpose of this lesson is to show you the parts of a lever.";
    const revision = vi.fn().mockResolvedValueOnce("Welcome back. I worked with my clients in the past and you should buy this lever.")
      .mockRejectedValueOnce(new Error("Provider unavailable"));
    for (let attempt = 1; attempt <= 2; attempt++) {
      expect(await reviseExplainerWriting(original, explainerWritingChecks, revision)).toEqual({
        draft: original, warnings: [expect.stringContaining("[opening_pattern]")],
      });
      expect(revision).toHaveBeenCalledTimes(attempt);
      expect(revision).toHaveBeenLastCalledWith(expect.stringContaining(original));
    }
  });
});
