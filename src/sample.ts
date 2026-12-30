import type { Doc, Mark, Project } from "./model";
import elina from "../examples/Elina.txt?raw";

function interview(
  name: string,
  participant: string,
  group: string,
  text: string,
  quotes: [string, ...(number | string)[]][],
): Doc {
  const marks: Mark[] = [];
  for (const [quote, ...links] of quotes) {
    const start = text.indexOf(quote);
    if (start < 0) throw Error("Missing fictional quotation in " + name);
    const range = { start, end: start + quote.length };
    for (const link of links)
      marks.push(
        typeof link === "number"
          ? { ...range, code: link }
          : { ...range, memo: link },
      );
  }
  return { name, participant, group, text, marks };
}
export function sampleComparison(): Project {
  return {
    codes: ["Belonging", "Small gestures", "Uncertainty"],
    docs: [
      interview("Elina · Week 1", "Elina", "Central", elina, [
        ["I stood outside for ten minutes.", 2],
        ["Aino waved me over.", 1],
        [
          "She’d written “Tervetuloa, Elina 🌿” on a little card by the kettle.",
          1,
          "The card comes up again in the follow-up interview.",
        ],
        ["after that I felt like I belonged there.", 0],
      ]),
      interview(
        "Elina · Month 3",
        "Elina",
        "Central",
        `Interviewer: What was different when you arrived today?

Elina: I went straight to the staff room. My own mug has a place on the shelf now.

Interviewer: What happened to the welcome card?

Elina: I copied it for the new volunteer. This time I was the one doing the waving.`,
        [
          ["My own mug has a place on the shelf now.", 0],
          ["I copied it for the new volunteer.", 1],
          ["This time I was the one doing the waving.", 0, 1],
        ],
      ),
      interview(
        "Sam · Week 1",
        "Sam",
        "West",
        `Interviewer: Did anyone help you get started?

Sam: The shift lead left me a map with the quiet corners circled. I used it three times on Monday.

Interviewer: Did you get a chance to meet the others?

Sam: They all seemed to know each other. I still feel like a visitor when I walk into the break room.`,
        [
          ["The shift lead left me a map with the quiet corners circled.", 1],
          [
            "I still feel like a visitor when I walk into the break room.",
            0,
            2,
            "A counterexample to the idea that a welcome gesture is enough.",
          ],
        ],
      ),
      interview(
        "Noor · Week 1",
        "Noor",
        "West",
        `Interviewer: How did the first shift go?

Noor: The timetable showed two starting times. I wasn’t sure which desk to report to.

Interviewer: What did you do?

Noor: I checked the rota and waited near the returns desk.`,
        [["I wasn’t sure which desk to report to.", 2]],
      ),
    ],
  };
}
