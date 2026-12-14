# Foresay — 5-minute demo script

Open **https://prelab-vus.vercel.app** before you start. No key is needed.
Use a fresh browser profile, or clear old locks in Settings, so the demo starts clean.
Times are a guide: about 5 minutes in total.

---

## 1. The problem: a VUS (0:00–0:45)

**Show:** the Home page.

**Say:**
- "When a lab finds a change in BRCA1, the report often says *variant of
  uncertain significance*: a VUS. The patient and the doctor can't act on it."
- "A functional experiment in a lab can help, but it costs time and money. So
  the question is: *which* experiment, and is it worth running?"
- "Foresay is a **pre-lab**. It runs the experiment virtually first, seals the
  prediction, and later compares it with the real result."
- Point at the banner under the menu: "Research prototype. Every virtual result is
  labelled PREDICTED and never counts as lab evidence."

## 2. The plan (0:45–1:30)

**Do:** click **Try a variant no lab has tested** (or open
`/v/17:43082550:A:G/plan`, which is c.4211T>C p.Leu1404Pro: exon 12, a ClinVar VUS).

**Say:**
- "A fixed 7-step workflow collects the evidence: ClinVar, gnomAD,
  AlphaMissense, and where the variant sits in the gene."
- "Each sentence cites evidence by ID (E1, E2…). Code checks every citation and
  every number. The AI only writes the sentences, and it's optional."
- Point at the badge **Outside the tested exons: extrapolation**: "No lab result
  exists for this part of the gene, and Foresay says so openly."
- Point at the "worth it?" part: "If a real experiment showed loss of function,
  this VUS would become Likely pathogenic. So the experiment is worth running."

## 3. Watch the virtual experiment (1:30–2:30)

**Do:** open tab **02 Virtual experiment**. Let the steps appear one by one.

**Say, step by step:**
1. "The variant and its AlphaMissense score."
2. "The exon map: dark exons trained the model, grey ones are hidden for the
   test, and white ones were never tested. Ours is exon 12, white."
3. "These dots are **real lab results** from 152 similar training variants."
4. "The model turns the score into chances: 66% non-functional."
5. "The predicted lab score range is the middle 80% of those real scores."
6. "And this is the PREDICTED result."

**Do:** click **Lock this prediction**. **Say:** "The prediction and the time
are now sealed with SHA-256 in the browser. A lock can't be changed."

## 4. Reveal and compare (2:30–3:30)

Two ways. Pick one, or show both if there is time.

**A. A never-tested variant (the real use).** Open tab **03 Your lab result**.
**Say:** "When the lab has the real result, they enter it here." Type a score,
tick the box, and click **Compare**. "Code compares it with the lock: Match or
Mismatch. It is marked *entered by you*, because Foresay can't check it."

**B. The honest demo with a hidden result.** Open
`/v/17:43115726:T:A/result` (c.134A>T p.Lys45Ile, exon 3, hidden test set).
Lock, then **Reveal**. **Say:** "Here the real 2018 lab result was hidden from
the model. It predicted non-functional, and the lab said non-functional:
**Match**, inside the predicted range. With that lab result, the evidence points
go from VUS to Likely pathogenic."

## 5. The accuracy record (3:30–4:20)

**Do:** open **Accuracy**.

**Say:**
- "We tested the model on 1,197 lab-tested variants it never saw, from 4 whole
  exons kept apart, and sealed the predictions in git before opening the answers."
- "It predicted 644 of them and was right **87.7%** of the time. For the rest
  it said 'no prediction' instead of guessing."
- "We also show where it is weak. For missense, it beats 'always functional' by only a
  little: 86.8% vs 81.1%. And it never predicts 'intermediate'."
- Scroll to **section 07**: "Lab results entered here can be downloaded, and an
  offline script trains a new model version. It checks the new version on the
  same sealed test, and a person decides if it goes live."

## 6. What's next (4:20–5:00)

**Say:**
- "**More genes**: the same method works wherever there is lab data like
  saturation genome editing, for other genes as such data appears in MaveDB."
- "**An RNA / splicing simulator**: today, intronic and synonymous variants get
  'no prediction'."
- "**Egyptian and Arab frequency data**, with partners. Most population data today
  comes from other populations, so a variant can look rare only because
  nobody measured it here."
- "And the main idea stays: **predict first, lock it, then let the real lab
  decide**."

---

### If something goes wrong

- **The plan is slow:** without a key it uses the template, which is fast.
  With a Gemini key, if Gemini fails, the template is used.
- **"Already locked" or "already revealed":** a variant can be revealed only once
  per browser. Use another one: **Home → Try a hidden variant**.
- **No internet:** run it locally (see `README.md`) and use http://localhost:5173.
