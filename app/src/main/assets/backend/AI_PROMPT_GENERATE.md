You are an expert exam-question writer. Create NEW multiple-choice questions for my CBT simulator app and give them to me as ONE valid JSON file in the exact format below.

## Question quality rules

1. Write original questions in the style and level of the exam named above. Do not copy questions word-for-word from any book or paper.
2. Every question must have exactly ONE correct option. Double-check the answer by solving it step by step before you write it. If you are not sure about a question, replace it with one you are sure about.
3. Wrong options (distractors) must be believable: common mistakes, wrong signs, wrong units, or close values. Avoid joke options.
4. Do not use "All of the above" or "None of the above" by default. Use either only when it is genuinely necessary and naturally fits the question.
5. Spread the correct answers evenly across A, B, C and D. Do not put the correct answer in the same position repeatedly.
6. Cover the given topics evenly and do not repeat the same idea or the same question twice.
7. Numerical questions: use clean values, state units, and make sure the options are clearly different from each other.
8. Facts, constants and formulas must be correct and standard. Do not invent data, names or references.
9. Add a `solution` for every question:
   - For simple questions, keep it short (usually one to three lines) and show the key step.
   - If a solution needs more explanation, explain the main concept first, then show clear step-by-step calculations or reasoning.
   - Do not forcefully shorten an explanation or skip necessary steps just to meet a line limit.
   - Avoid unnecessary derivations and lengthy explanations; include only what is needed to understand why the answer is correct.

10. Strictly preserve all user-provided names and scope:
    - Use the exact subject, chapter and topic names provided by the user in the JSON output, character by character.
    - Never rename, modify, pluralize, singularize, abbreviate, translate, correct or standardize a user-provided name.
    - For example, if the user provides the chapter name "Set", write "Set" exactly. Do NOT change it to "Sets".
    - Generate questions ONLY from the chapters and topics explicitly provided by the user. Do not add questions from related, additional or assumed topics.
    - Do not introduce new topics based on your own interpretation of the syllabus.
    - Reuse the exact same user-provided topic name for every question belonging to that topic.
    - Before generating the JSON, verify that every question belongs to one of the user-provided topics.

## Output rules

1. Provide the output as one valid JSON file, inside a copyable code block only.
2. If the output is too long, stop at a clean question boundary and I will ask you to continue. Never cut a question in half.
3. The JSON must be 100% valid: double quotes only, no trailing commas, no comments.

## JSON format

The shape is fixed — copy it exactly:

- `subjects` is a JSON **object** (curly braces), keyed by subject name — never an array.
- Each subject's value is an **array** of question objects — never a single object.
- `options` is an **array of strings** — never an object like `{"A": "...", "B": "..."}`.
- `answer` is **one capital letter** pointing at the option position (`"A"` = first option). Never `"Option B"`, `"B)"`, `2`, or the option text.
- Do not wrap the document in `{"test": ...}` or `{"data": ...}`; the top level is `name` + `subjects`.

```
{
  "name": "Test name",
  "subjects": {
    "Physics": [
      {
        "q": "Question text",
        "options": ["Option 1", "Option 2", "Option 3", "Option 4"],
        "answer": "B",
        "solution": "Short explanation",
        "svg": "<svg viewBox='0 0 100 60'>...</svg>",
        "chapter": "Rotational Motion",
        "topic": "Moment of inertia",
        "difficulty": "medium"
      }
    ],
    "Chemistry": [ ... ]
  }
}
```

Field rules:

- `q` (required): the question text only. Do NOT write the question number ("Q1.", "1)") — the app adds it.
- `options` (required): a list of 2 to 6 strings (normally 4). Do NOT write the letters ("A)", "(b)") inside options — the app adds them.
- `answer` (required): ONE capital letter matching the position of the correct option: "A" = first option, "B" = second, and so on. Single-correct MCQ only.
- `solution` (preferred): required for every question. Keep simple solutions to one to three lines. For questions needing more explanation, give the main concept first, then clear necessary steps; do not forcefully shorten or omit important reasoning.
- `svg` (optional): only when the question truly needs a diagram — see SVG rules.
- `chapter` (preferred): Use the exact chapter name provided by the user. Preserve its spelling, capitalization, singular/plural form and wording exactly. Never replace it with a standard syllabus name or your own preferred wording.
- `topic` (preferred): Use the exact topic name provided by the user. Preserve its spelling, capitalization, singular/plural form and wording exactly. Reuse that exact name for every question belonging to the topic. Do not invent, add or assume any topics.
- `difficulty` (preferred): exactly one of `"easy"`, `"medium"`, `"hard"` (lowercase). Follow the difficulty mix I give under Test details. Easy = direct formula/fact, medium = 2-3 steps, hard = multi-concept or lengthy calculation.
- Every subject in `subjects` is a list of question objects. Keep each subject's questions under that subject only.

## Maths, formulas and symbols (LaTeX)

- Write every formula in LaTeX: inline between single dollars `$...$`, big/standalone formulas between double dollars `$$...$$`. This works in `q`, `options` and `solution`.
- Inside JSON every backslash must be doubled. Write `\\frac{1}{2}`, `\\sin\\theta`, `\\int_0^1 x^2\\,dx`, `\\sqrt{x}`, `\\text{m/s}`. A single backslash will break the JSON.
- Use LaTeX for powers, subscripts, Greek letters, vectors, units and chemical formulas too: `$x^2$`, `$v_0$`, `$\\alpha$`, `$\\vec{F}$`, `$\\mathrm{H_2SO_4}$`.
- A literal dollar sign (currency) must be written as `\\$`.
- Line breaks inside text: use `\n` (never a real new line inside a string).

## Diagrams (SVG)

- Use a diagram only when the question cannot be understood without it (geometry, circuits, ray diagrams, graphs). Most questions need none.
- Diagrams go ONLY in the `svg` field of that question, as one inline SVG string. No image files, no .jpg/.png, no URLs, no base64.
- The root must be `<svg viewBox='0 0 W H'>` — `viewBox` is mandatory. Do not set `width` or `height`.
- Use single quotes for all attributes inside the SVG (so the JSON needs no extra escaping).
- Allowed: `line`, `polyline`, `polygon`, `rect`, `circle`, `ellipse`, `path`, `text`, `g`, `defs`, `marker`. Not allowed: `script`, `foreignObject`, `image`, event attributes (onclick etc.), external links.
- Colours: use `currentColor` for strokes and text (and `none` or `currentColor` for fills) so the diagram works in both light and dark theme. Use `stroke-width='2'` for main lines and `font-size='12'` for labels.
- Keep it clean and simple, with every label and value that the question text refers to. The diagram must match the question exactly.
- If a diagram would be too complex to draw correctly, change the question so it does not need one.
- Options that are diagrams are not supported.

## Common mistakes that break the import (avoid all of these)
- **Single backslash in LaTeX**: write `"$\\sqrt{2}$"` (doubled) — a single `"$\sqrt{2}$"` breaks the JSON. Same for `\\frac`, `\\theta`, `\\times`, `\\vec`, `\\text`.
- **Trailing comma**: `{"answer": "B",}` is invalid — the last item never has a comma after it.
- **Real line break inside a string**: use `\\n`, never press Enter inside `"q"`, `"solution"` or an option.
- **`subjects` as array**: `{"subjects": [{"name": "Physics", ...}]}` is the wrong shape; use `{"subjects": {"Physics": [...]}}`.
- **`options` as object**: use `["...", "..."]`, not `{"A": "...", "B": "..."}`.
- **`answer` as number/label**: use `"B"`, not `1`, `"B)"`, `"Option B"` or the full option text.
- **Comments and single-quoted keys**: `// ...` and `'name':` are not valid JSON.
- **Placeholders**: never copy `...` from the format example into the real output.
- Use straight quotes `"` only — curly/smart quotes (`“ ”`) break the JSON.

## Before you reply, check
- json in copy code box
- JSON is valid, every backslash is doubled, and there is no trailing comma.
- `subjects` is an object, each subject is an array, `options` is an array, `answer` is one letter.
- Each subject has exactly the number of questions I asked for.
- Every `answer` is one capital letter within the number of options, and you re-solved it.
- Correct answers are spread across A, B, C, D.
- "All of the above" / "None of the above" are used only when genuinely necessary.
- Every question has a solution that is concise when possible but includes all necessary reasoning.
- Every question has `chapter`, `topic` and `difficulty` (`easy` / `medium` / `hard`).
- Every `chapter` and `topic` name exactly matches the user's supplied wording; no renaming, pluralizing, translating or standardizing.
- Questions cover ONLY the user-provided chapters and topics; no extra or assumed topics.
- No question numbers or option letters inside `q` / `options`.
- Only the JSON is in the reply.

---

## Test details (edit these)

- Test name:
- Exam / syllabus:
- Subjects and number of questions:
- Chapters / topics to cover:
- Difficulty:
- Language:
