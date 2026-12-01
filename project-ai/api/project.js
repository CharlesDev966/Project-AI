/* Project AI Studio backend (Vercel serverless function, free plan).
   Talks to any OpenAI-compatible chat API. Default: Groq's free plan (llama-3.3-70b-versatile). xAI Grok works too (set AI_BASE_URL and AI_MODEL).
   Keeps the key secret, limits use per visitor and per day, streams text back. */
const AI_KEY = process.env.AI_API_KEY || process.env.GROQ_API_KEY || process.env.XAI_API_KEY;
const AI_BASE = (process.env.AI_BASE_URL || (process.env.XAI_API_KEY && !process.env.AI_API_KEY && !process.env.GROQ_API_KEY ? "https://api.x.ai/v1" : "https://api.groq.com/openai/v1")).replace(/\/+$/, "");
// Groq retired llama-3.3-70b-versatile and llama-3.1-8b-instant on 16 Aug 2026. If an old name is still set in Vercel env vars, swap it automatically.
const RETIRED = { "llama-3.3-70b-versatile": "openai/gpt-oss-120b", "llama-3.1-8b-instant": "openai/gpt-oss-20b", "llama3-70b-8192": "openai/gpt-oss-120b", "llama3-8b-8192": "openai/gpt-oss-20b" };
const WANT = process.env.AI_MODEL || process.env.GROQ_MODEL || (AI_BASE.includes("x.ai") ? "grok-4.3" : "openai/gpt-oss-120b");
const MODEL = AI_BASE.includes("groq.com") && RETIRED[WANT] ? RETIRED[WANT] : WANT;
const IS_GPT_OSS = MODEL.includes("gpt-oss");
const PRIOR_CHARS = parseInt(process.env.AI_PRIOR_CHARS || "7000", 10); // how much earlier text is sent back for consistency (smaller = fewer tokens per call, which suits free plans)
const USER_LIMIT = parseInt(process.env.PROJECT_USER_LIMIT || "20", 10);    // AI calls per student per 24h (9 = one full draft: plan + 8 parts; the rest are for regenerating parts)
const GLOBAL_LIMIT = parseInt(process.env.PROJECT_GLOBAL_LIMIT || "160", 10); // AI calls for everyone per 24h (protects the free quota)

const LEVELS = ["High School", "Undergraduate / Bachelor's", "Master's"];
const CITES = ["APA 7th edition", "Harvard", "MLA", "Chicago", "IEEE"];
const clean = (v, n) => String(v || "").replace(/[\u0000-\u001f]+/g, " ").trim().slice(0, n);
const fail = (res, code, error) => { res.statusCode = code; res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify({ error })); };
const total = r => parseInt((r.headers.get("content-range") || "0/0").split("/")[1], 10) || 0;

/* ---------- AI call helpers (OpenAI-compatible chat completions) ---------- */
const shape = sc => sc.type === "ARRAY" ? [shape(sc.items)] : sc.type === "OBJECT" ? Object.fromEntries(Object.entries(sc.properties).map(([k, v]) => [k, shape(v)])) : (sc.enum ? sc.enum.join(" | ") : "string");
const JSON_RULE = sc => `\n\nReturn ONLY one valid JSON object (no markdown, no commentary) in exactly this shape. Replace each placeholder with real content. Arrays hold as many items as the rules above ask for:\n${JSON.stringify(shape(sc))}`;
/* ---------- provider chain: Groq (or whatever AI_* points to) first, then Gemini, then OpenRouter ----------
   All three speak the OpenAI chat-completions format, so the rest of this file does not change.
   A provider is skipped when its key is not set. If one fails (rate limit, request too large, outage, bad key), the next one is tried. */
const PROVIDERS = [
  { name: "primary", base: AI_BASE, key: AI_KEY, model: MODEL },
  { name: "gemini", base: "https://generativelanguage.googleapis.com/v1beta/openai", key: process.env.GEMINI_API_KEY, model: process.env.GEMINI_MODEL || "gemini-2.5-flash" },
  { name: "openrouter", base: "https://openrouter.ai/api/v1", key: process.env.OPENROUTER_API_KEY, model: process.env.OPENROUTER_MODEL || "openai/gpt-oss-120b:free" }
].filter(p => p.key);
function callProvider(p, { system, user, max, temp, json, stream }) {
  const body = { model: p.model, messages: [{ role: "system", content: system }, { role: "user", content: user }], max_tokens: max, temperature: temp };
  if (p.name === "primary" && p.model.includes("gpt-oss") && p.base.includes("groq.com")) body.reasoning_effort = "low"; // gpt-oss "thinks" first; keep it short so the token budget goes to the answer
  if (json) body.response_format = { type: "json_object" };
  if (stream) body.stream = true;
  return fetch(p.base + "/chat/completions", { method: "POST", headers: { Authorization: "Bearer " + p.key, "content-type": "application/json" }, body: JSON.stringify(body) });
}
/* Some providers reject their own malformed JSON (400 json_validate_failed). That is random, so retry up to twice at a lower temperature before moving on. */
async function callWithJsonRetry(p, o) {
  for (let n = 0; ; n++) {
    const r = await callProvider(p, n ? Object.assign({}, o, { temp: Math.min(o.temp == null ? 0.5 : o.temp, 0.4) }) : o);
    if (!o.json || r.status !== 400) return r;
    const t = await r.text().catch(() => "");
    if (!/json_validate_failed/.test(t) || n >= 2) return new Response(t, { status: 400, headers: { "content-type": "application/json" } });
    console.error("ai json retry", p.name, n + 1);
  }
}
/* Workload split: each chapter has a preferred provider so no single free quota carries the whole project.
   Groq (small request limits) gets the short parts, Gemini (huge context) the longest chapters, OpenRouter the rest.
   If the preferred provider fails, the others are tried in order. Set AI_SPLIT=off in Vercel to go back to "Groq first for everything". */
const SPLIT = { c1: "primary", c2a: "gemini", c2b: "openrouter", c3: "gemini", c4: "gemini", c5: "primary", abs: "primary", refs: "openrouter" };
async function aiCall(o) {
  let last = null;
  const order = o.prefer && process.env.AI_SPLIT !== "off" ? PROVIDERS.slice().sort((a, b) => (b.name === o.prefer) - (a.name === o.prefer)) : PROVIDERS;
  for (const p of order) {
    try {
      const r = await callWithJsonRetry(p, o);
      if (r.ok) { if (o.prefer ? p.name !== o.prefer : p.name !== "primary") console.error("ai fallback used:", p.name); return r; }
      const t = await r.text().catch(() => "");
      console.error("ai provider failed", p.name, r.status, t.slice(0, 300));
      last = new Response(t, { status: r.status, headers: { "content-type": "application/json" } });
    } catch (e) { console.error("ai provider unreachable", p.name, e && e.message); }
  }
  if (last) return last;
  throw new Error("no AI provider available");
}
const aiText = d => ((d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content) || "");
const aiErr = st => st === 429 ? "The free AI quota is busy right now. Wait a minute and try again." : (st === 401 || st === 403) ? "The AI key was rejected (code " + st + "). Please tell the site admin." : "The assistant is unavailable right now (code " + st + ").";
const parseJson = t => JSON.parse(String(t).replace(/^\s*```(?:json)?|```\s*$/g, "").trim());


/* simple in-memory limiter (per server instance): AI calls per visitor per 24h */
const HITS = new Map();
function hit(req, kind) {
  const ip = ((req.headers["x-forwarded-for"] || "").split(",")[0] || (req.socket && req.socket.remoteAddress) || "anon").trim();
  const key = (req.pjUser ? req.pjUser.id : ip) + "|" + kind, now = Date.now(), arr = (HITS.get(key) || []).filter(t => now - t < 864e5);
  const max = kind === "topics" ? TOPIC_LIMIT : USER_LIMIT;
  if (arr.length >= max) { HITS.set(key, arr); return false; }
  arr.push(now); HITS.set(key, arr); return true;
}
const TOPIC_LIMIT = parseInt(process.env.PROJECT_TOPIC_LIMIT || "12", 10); // topic searches per student per 24h
const TOPIC_SYSTEM = `You are an experienced final-year project supervisor at a Nigerian university. You suggest project topics that a student can realistically finish in one or two semesters.
Rules: every topic must be specific (a named variable relationship, population, place or period), researchable with data the student can actually get, and written as a proper academic title. Vary the angle across topics. Use the Nigerian setting where relevant (FIRS, CBN, FRC, ICAN, NGX, SMEDAN, IFRS adoption). Never claim statistics, findings or named reports you are not sure exist. Do not repeat the same idea in different words.`;
const TOPIC_SCHEMA = { type: "ARRAY", items: { type: "OBJECT", properties: {
  title: { type: "STRING" }, angle: { type: "STRING" }, method: { type: "STRING" }, data: { type: "STRING" }, difficulty: { type: "STRING", enum: ["Easy", "Moderate", "Challenging"] } },
  required: ["title", "angle", "method", "data", "difficulty"] } };

async function topicsMode(req, res, body) {
  const f = body.form || {};
  const field = clean(f.field, 100);
  if (field.length < 3) return fail(res, 400, "Enter your field of study.");
  const interest = clean(f.interest, 120), scope = clean(f.scope, 100);
  const level = LEVELS.includes(f.level) ? f.level : LEVELS[1];
  const approach = ["Any", "Quantitative", "Qualitative", "Mixed"].includes(f.method) ? f.method : "Any";
  if (!hit(req, "topics")) return fail(res, 429, "You have used today's topic searches. Please come back tomorrow.");

  const msg = `Suggest 6 project topics.\nField of study: ${field}\nStudent interests: ${interest || "not stated, choose current and relevant areas"}\nPlace or sector focus: ${scope || "Nigeria in general"}\nAcademic level: ${level}\nPreferred approach: ${approach}\n\nFor each topic give: title (a proper academic title), angle (1 or 2 sentences on the problem or gap it addresses), method (one sentence: design, sample or sources, and analysis technique), data (where the student can realistically get the data), difficulty (Easy, Moderate or Challenging).`;
  const TS = { type: "OBJECT", properties: { topics: TOPIC_SCHEMA } };
  let up;
  try { up = await aiCall({ system: TOPIC_SYSTEM + JSON_RULE(TS), user: msg, max: 2500, temp: 0.7, json: true }); }
  catch (e) { return fail(res, 502, "The assistant could not be reached. Try again."); }
  if (!up.ok) { console.error("ai topics", up.status, await up.text().catch(() => "")); return fail(res, up.status === 429 ? 429 : 502, aiErr(up.status)); }
  let topics;
  try {
    const d = await up.json();
    let arr = parseJson(aiText(d)); if (!Array.isArray(arr)) arr = arr.topics;
    topics = arr.filter(t => t && t.title).slice(0, 8).map(t => ({
      title: clean(t.title, 220), angle: clean(t.angle, 500), method: clean(t.method, 360), data: clean(t.data, 300),
      difficulty: ["Easy", "Moderate", "Challenging"].includes(t.difficulty) ? t.difficulty : "Moderate" }));
    if (!topics.length) throw new Error("empty");
  } catch (e) { return fail(res, 502, "The assistant returned an unreadable answer. Tap Generate again."); }
  res.statusCode = 200; res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify({ topics }));
}


/* ====================================================================================================
   PROJECT AI v2: department format writer
   Format measured from the department project file (Chapters 1 to 3) and the earlier Chapters 4 and 5.
   ==================================================================================================== */
const STUDY = require("../pj-study.js");

const SYSTEM_T = `You write final year project drafts for the Department of {{FIELD}} at a Nigerian university. The student's field is {{FIELD}}: use the terminology, theories, laws, institutions and examples proper to that field, and keep every claim and reference relevant to it. Every draft follows the department's project format exactly. You write one part at a time, and the parts are joined into one clean document, so follow each brief to the letter.

VOICE
- Formal Nigerian academic English with British spelling (organisation, analyse, programme, behaviour, labour, centre, favour, licence).
- Third person only: "This study", "The study", "The researcher". Never "I", "we" or "you".
- Past tense for what the study did and found. Present tense for definitions, theory and established facts.
- Write full, flowing paragraphs of 80 to 130 words (four to six sentences). The average sentence runs to about 22 words, mixing short and long sentences. No one sentence paragraphs except inside lists.
- Be concrete. Name the sector, the case study and real Nigerian institutions where they are relevant (for example FRC, ICAN, CBN, NBC, NGX, SEC, FIRS, IFRS).

PUNCTUATION AND STYLE (strict: the department rejects drafts that break these)
- Never use an em dash or an en dash. Never use a hyphen as a dash, a separator or a bullet. Use a comma, a colon, brackets or a new sentence instead.
- A hyphen may appear only inside a genuine compound word such as activity-based, decision-making, socio-economic, Chi-square, 4-point or long-term. Write "ex post facto" without hyphens.
- Write ranges in words: "2016 to 2020", "30 to 39 years", "between 10 and 20 per cent".
- No markdown. No # headings, no asterisk or hyphen bullets, no horizontal rules, no emojis. The only emphasis allowed is bold written with **double asterisks**, and only where a brief asks for a bold lead term. Italics are written with __double underscores__ and are used only for journal and book titles in references.
- Avoid stock phrases: delve, tapestry, realm, testament, navigate, unlock, leverage (as a verb), game changer, "in today's world", "it is important to note", "plays a crucial role", "ever evolving", "shed light on", "underscores the importance". Use Moreover, Furthermore and In conclusion at most once in a section.
- Begin paragraphs differently. Never open two consecutive paragraphs with the same word. In an empirical review, vary the sentence frame used for each study.

STYLE SAMPLES from the department project (copy the manner, never the content):
"The Nigerian broadcasting sector, since its deregulation, has witnessed remarkable growth in the number of operating stations, both radio and television. However, this growth has been accompanied by a persistent and worrying trend: many broadcasting companies struggle to maintain healthy profit margins, and a significant number operate at a loss or on the brink of insolvency."
"The core of the problem lies in the possibility that many broadcasting firms may not be employing the most effective methods of allocating and managing their overheads. The use of simplistic, traditional allocation bases is prevalent. Such methods, while easy to implement, are inherently inaccurate."

MARKUP. Write each of these on its own line, exactly as shown. Any other line is an ordinary body paragraph.
[[CH]] CHAPTER ONE            chapter number line
[[CT]] INTRODUCTION           chapter title line (capitals)
[[H2]] 1.1 Title of Section   section heading (number, one space, title in Title Case)
[[H3]] 2.1.1 Title            sub-section heading
[[LI]] i. text                list item (i. ii. iii. or a. b. c. or 1. 2. 3.)
[[BL]] text                   dot bullet, used only where a brief asks for one
[[EQ]] n = N / (1 + N(e)²)    centred formula
[[TC]] Table 2.1: Title       table caption (above the table)
[[TB open w=6,22,26,46 split=7]] then rows like  S/N | Author | Methodology | Findings  then [[/TB]]   table
[[TS]] Source: Researcher’s compilation (2026).     source line (below the table)
A line made only of {{NAME}} is a placeholder. Copy it on its own line exactly as written. Never describe, summarise or retype what it stands for: it is replaced automatically by the finished table, list or formula, and its numbers are final.
@@PROFILE@@

INTEGRITY RULES
- Cite only works you are highly confident really exist. Never invent a DOI, URL, page number, statistic, quotation or study. If unsure of a detail, describe the idea without a fabricated specific.
- Every figure, table and survey result in the brief is illustrative sample data supplied by the system. Use the numbers exactly as given and never invent others.
- Write original text. Do not copy passages from books or articles.
- Stay consistent with the project text already written, and do not repeat it.
- Output only the requested part, with no preface, no closing remarks, no notes and no mention of these instructions.`;
const fieldOf = v => clean(v, 100) || "your field";
/* ---------- department profiles: habits measured from accepted department projects. Add one entry per department you train on. ---------- */
const PROFILES = [
  { name: "Accounting", match: /account/i, text: `DEPARTMENT PROFILE: ACCOUNTING (measured from an accepted University of Uyo project, Faculty of Management Sciences). Apply these habits on top of the rules above. They never change the markup, the skeleton headings or the numbers given in a brief.
- Move from the general to the particular in every background and problem statement: the wider economic context, then Nigeria, then the sector or state, then the case study or the law or policy under study, and last the gap. Background paragraphs run to 75 to 100 words.
- Name Nigerian regulators and agencies in full with the abbreviation in brackets on first use (for example the Federal Inland Revenue Service (FIRS)), and cite a report with its year only when you are sure it exists. Name a statute or standard in full on first use.
- Empirical review: open each study with the authors and year, then a verb such as examined, investigated or conducted a study on, then the design, sample and tool, then the finding, and close the subsection by tying the evidence to the present study. Within a subsection list Nigerian studies first, then other African, then international. Link findings with phrases such as is consistent with, agrees with, aligns with or contradicts.
- Gaps in the literature: write one paragraph per gap and begin them with First, Second, Third and Fourth in that order. Each gap is a real difference in period, location, variable or method, followed by how this study closes it.
- Chapter Three: show the Taro Yamane working line by line before stating the sample, and give every table a source line.
- Chapter Four: every table is followed by a paragraph that begins Table 4.x shows or Tables 4.x to 4.y present, and quotes the counts with their percentages (for example twenty three respondents, representing 29.5 per cent, ...). Never begin a sentence with a numeral. A hypothesis section restates the null hypothesis, shows the table, then gives the statistic, the decision (reject or do not reject) and what it means for the sector.
- Discussion of findings: one subsection per finding. State the result first, explain it through a named theory from Chapter Two, then compare it with one or two earlier studies already cited.
- Chapter Five: lists use roman numerals (i. ii. iii.). Each recommendation is addressed to a named actor (regulators, management, owners, professional bodies) and tied to a finding. The suggestions for further studies ask for actual longitudinal or wider data, other states or sectors, and other variables.` },
];
const profileFor = field => { const p = PROFILES.find(x => x.match.test(field || "")); return p ? p.text : ""; };
const sysFor = field => SYSTEM_T.replace(/\{\{FIELD\}\}/g, fieldOf(field)).replace("@@PROFILE@@", () => { const t = profileFor(fieldOf(field)); return t ? "\n" + t : ""; });
const SYSTEM = sysFor("Accounting");

/* ---------- blueprint (the plan every section is written from) ---------- */
const BP_SYSTEM_T = `You are a final year project supervisor in the Department of {{FIELD}} at a Nigerian university. Use the terminology, theories, laws, institutions and examples proper to {{FIELD}}. You turn a student's topic into a precise study plan that follows the department's project pattern: one dependent variable, three or four independent variables, and the same number of objectives, research questions and null hypotheses. Use British spelling. Never use em dashes, en dashes or hyphens as dashes. Hyphens only inside genuine compound words.`;
const bpSysFor = field => BP_SYSTEM_T.replace(/\{\{FIELD\}\}/g, fieldOf(field));
const strArr = { type: "ARRAY", items: { type: "STRING" } };
const BP_SCHEMA = { type: "OBJECT", properties: {
  design: { type: "STRING", enum: ["survey", "expost"] }, title: { type: "STRING" }, construct: { type: "STRING" }, org: { type: "STRING" }, orgShort: { type: "STRING" }, place: { type: "STRING" }, sector: { type: "STRING" }, controlName: { type: "STRING" },
  dv: { type: "OBJECT", properties: { name: { type: "STRING" }, abbr: { type: "STRING" }, phrase: { type: "STRING" }, definition: { type: "STRING" }, statements: strArr }, required: ["name", "abbr", "phrase", "definition", "statements"] },
  ivs: { type: "ARRAY", items: { type: "OBJECT", properties: { name: { type: "STRING" }, abbr: { type: "STRING" }, phrase: { type: "STRING" }, definition: { type: "STRING" }, verb: { type: "STRING", enum: ["determine", "assess", "examine", "ascertain", "evaluate", "investigate"] }, expected: { type: "STRING", enum: ["+", "-"] }, statements: strArr }, required: ["name", "abbr", "phrase", "definition", "verb", "expected", "statements"] } },
  strata: strArr, theories: { type: "ARRAY", items: { type: "OBJECT", properties: { name: { type: "STRING" }, by: { type: "STRING" } }, required: ["name", "by"] } },
}, required: ["design", "title", "construct", "org", "orgShort", "place", "sector", "controlName", "dv", "ivs", "strata", "theories"] };

function checkLimits(req, res) {
  if (!hit(req, "draft")) { fail(res, 429, "You have used today's Project AI drafts. Please come back tomorrow."); return false; }
  return true;
}

async function blueprintMode(req, res, body) {
  const f = body.form || {}, topic = clean(f.topic, 300);
  if (topic.length < 8) return fail(res, 400, "Describe your topic in a sentence.");
  const method = ["auto", "survey", "expost"].includes(f.method) ? f.method : "auto", level = LEVELS.includes(f.level) ? f.level : LEVELS[1], field = clean(f.field, 100) || "Accounting";
  const org = clean(f.org, 80), groups = clean(f.groups, 140), pop = parseInt(f.population, 10) || 0;
  if (!checkLimits(req, res)) return;
  const msg = `Plan this project.
Topic: ${topic}
Field of study: ${field}
Academic level: ${level}
Preferred method: ${method === "auto" ? "not stated (choose the better one)" : method === "survey" ? "questionnaire survey" : "ex post facto using secondary data"}
Case study organisation named by the student: ${org || "none given"}
Respondent groups named by the student: ${groups || "none given"}

RULES
1. design: use "survey" when the data come from people (staff, managers, customers, owners) through a questionnaire, and "expost" when the data are figures taken from published annual reports of quoted firms. Obey the student's preferred method when one is stated, except that "expost" is only allowed when the field is accounting, finance, banking, economics, business or management and the topic is about quoted firms; for every other field always use "survey".
2. title: a proper academic title in Title Case. For a survey: "X and Y of Z: A Case Study of ORG". For ex post facto: "The Effect of X on Y of Quoted Z in Nigeria". No dashes.
3. org: the full case study organisation (use the student's if given, otherwise the one in the topic, otherwise a sensible type of organisation in Akwa Ibom or Nigeria). orgShort is a short name (for example "AIT Port Harcourt"). place is town and state. For ex post facto, org describes the group of firms (for example "quoted oil and gas firms in Nigeria") and orgShort is "the sampled firms".
4. sector: a short phrase such as "broadcasting industry". construct: the overall concept that the independent variables belong to, in Title Case, such as "Overhead Costing" or "Tax Incentives" (used in headings like "Dimensions of Overhead Costing").
5. dv: ONE dependent variable. name in Title Case, abbr of 3 to 5 capitals, phrase is a lowercase noun phrase for use after "of the" (for example "profitability"), definition in one sentence of at most 28 words, and exactly 4 statements for a 4-point agreement scale about this variable (positive wording, about 14 words each, all different).
6. ivs: 4 independent variables (3 only if the topic truly has no fourth). Each has name in Title Case, abbr of 2 to 5 capitals, phrase in lowercase for use after "the relationship between the" (for example "method of overhead cost allocation"), definition of at most 28 words, verb chosen from determine, assess, examine, ascertain, use each verb once, expected sign "+" or "-" for its effect on the dependent variable, and exactly 4 statements about the practice or condition. Statements 1 to 3 describe the practice. Statement 4 must read: "The <phrase> significantly affects the <dv phrase> of <orgShort>." For ex post facto studies the statements are still required but are not used for analysis.
7. strata: exactly 3 respondent groups (for a survey, departments of the organisation or categories of respondents; for ex post facto, three short labels such as "Small firms", "Medium firms", "Large firms").
8. controlName: "Department" or "Respondent Category" for a survey, "Firm Size" for ex post facto.
9. theories: exactly 4 real, well known theories that suit the topic, each with its real proponent (for example "Activity-Based Costing Theory", "Cooper and Kaplan"). Only theories you are sure exist.
10. Do not use dashes of any kind in any text.`;
  let up;
  try { up = await aiCall({ system: bpSysFor(field) + JSON_RULE(BP_SCHEMA), user: msg, max: 4500, temp: 0.6, json: true }); }
  catch (e) { return fail(res, 502, "The assistant could not be reached. Try again."); }
  if (!up.ok) { console.error("ai blueprint", up.status, await up.text().catch(() => "")); return fail(res, up.status === 429 ? 429 : 502, aiErr(up.status)); }
  let bp;
  try {
    const d = await up.json();
    bp = STUDY.sanitizeBp(parseJson(aiText(d)));
    if (!bp) throw new Error("incomplete");
    if (method !== "auto") bp.design = method;
    bp.field = field; if (pop) bp.population = pop;
  } catch (e) { return fail(res, 502, "The assistant returned an incomplete plan. Tap Start again."); }
  res.statusCode = 200; res.setHeader("Content-Type", "application/json"); res.setHeader("Cache-Control", "no-store"); res.end(JSON.stringify({ bp }));
}

/* ---------- streaming placeholder expander: {{T4_AGE}} becomes the finished table, even across chunk boundaries ---------- */
function expander(map) {
  let buf = "";
  const sub = s => s.replace(/\{\{\s*([A-Z0-9_]+)\s*\}\}/g, (m, k) => Object.prototype.hasOwnProperty.call(map, k) ? map[k] : "");
  return {
    push(t) { buf += t; const i = buf.lastIndexOf("{{"); let cut = buf.length; if (i >= 0 && buf.indexOf("}}", i) < 0) cut = i; else if (buf.endsWith("{")) cut = buf.length - 1; const out = sub(buf.slice(0, cut)); buf = buf.slice(cut); return out; },
    end() { const out = sub(buf).replace(/\{\{[^}]*$/, ""); buf = ""; return out; },
  };
}

/* ---------- section briefs ---------- */
const plainLine = l => l.replace(/^\[\[LI\]\]\s*/, "").replace(/\*\*/g, "");
function brief(bp, S, f) {
  const post = bp.design === "expost";
  return `PROJECT BRIEF
Title: ${bp.title}
Case study: ${bp.org}${bp.place ? " (" + bp.place + ")" : ""}. Short name: ${bp.orgShort}. Sector: ${bp.sector}. Field: ${bp.field || f.field || "Accounting"}. Level: ${f.level || "Undergraduate"}.
Research design: ${post ? "ex post facto, using secondary data from published annual reports analysed by regression" : "descriptive survey with a structured questionnaire, with a supporting analysis of available departmental or organisational records where relevant"}.
Dependent variable: ${bp.dv.name} (${bp.dv.abbr}): ${bp.dv.definition}
Independent variables:
${bp.ivs.map((v, i) => `${i + 1}. ${v.name} (${v.abbr}): ${v.definition}`).join("\n")}
Control variable: ${bp.controlName}.
Theories (in this order): ${bp.theories.map(t => t.name + " (" + t.by + ")").join("; ")}.
OBJECTIVES (fixed, same wording in every chapter):
${S.lines.obj.map(plainLine).join("\n")}
RESEARCH QUESTIONS (fixed):
${S.lines.rq.map(plainLine).join("\n")}
HYPOTHESES (fixed):
${S.lines.hypl.map(h => h.replace(/\*\*/g, "")).join("\n")}
FACTS (computed by the system, exact; use them as given):
${S.facts.map(x => "- " + x).join("\n")}`;
}
const IVN = bp => bp.ivs.map(v => v.name + " (" + v.abbr + ")").join(", ");
const sectorRef = bp => bp.sector || "the sector";

const SEC = {
  abs: { words: 310, t: (bp, S) => `Write the ABSTRACT as ONE paragraph of 290 to 330 words, with no heading and no markup tokens. Move through: the background and problem, the objective, the research design, the population and sample size and sampling method, the instrument or data source and the analysis technique (with the actual numbers from FACTS), the main findings stated exactly as in FACTS (say which hypotheses were rejected or not rejected), the conclusion, and the main recommendations. Past tense. State that the figures are drawn from the study's data. Do not cite sources.` },

  c1: { words: 3050, t: (bp, S) => {
    const post = bp.design === "expost", rel = post ? "effect of" : "relationship between", m = bp.ivs.length;
    return `Write CHAPTER ONE: INTRODUCTION: about 3,000 words in about 33 paragraphs, using exactly this skeleton. Do not add or drop sections.

[[CH]] CHAPTER ONE
[[CT]] INTRODUCTION
[[H2]] 1.1 Background to the Study
7 paragraphs of 95 to 115 words: (1) the sector and its place in the Nigerian economy; (2) the operating environment, competition and cost pressures; (3) why the dependent variable matters for survival and growth; (4) to (6) the independent variables and how each relates to the dependent variable, using the exact names and abbreviations; (7) the case study and the purpose of the study.
[[H2]] 1.2 Statement of the Problem
3 paragraphs of 130 to 150 words: (1) the situation and the evidence of the problem; (2) the mechanism by which weaknesses in the independent variables hurt the dependent variable; (3) the gap, the case study and why this study is needed. No fabricated statistics.
[[H2]] 1.3 Objectives of the Study
One paragraph of about 60 words: "The main objective of this study is to examine the ${rel} ${post ? "the independent variables and" : "overall"} ... " in your own words, naming the dependent variable and ${bp.orgShort}, ending with: "Specifically, the study intends to achieve the following objectives; to:"
{{OBJ}}
[[H2]] 1.4 Research Questions
One sentence: "In line with the objectives of the study, the following research questions were formulated to guide the study:"
{{RQ}}
[[H2]] 1.5 Hypotheses of the Study
One sentence: "The following null hypotheses were formulated and tested at the 5% level of significance:"
{{HYP}}
[[H2]] 1.6 Significance of the Study
A lead-in paragraph of about 45 words, then 6 paragraphs of 75 to 95 words, each beginning "To the management of ...", "To investors and owners ...", "To regulators and policy makers ..." (name the real bodies), "To professionals in ${bp.field || 'the field'} ...", "To academics and researchers ...", "To students and the general public ...". Plain text, no bold.
[[H2]] 1.7 Scope and Limitations of the Study
Two paragraphs of 80 to 90 words on the scope (variables, population, location, period). Then one lead-in sentence "The study was subject to the following limitations:" and 4 paragraphs of 55 to 75 words, each beginning with a bold label such as **Geographical Scope:**, **Data Availability and Accessibility:**, **Respondent Bias:**, **Time and Resource Constraints:**.
[[H2]] 1.8 Operational Definition of Key Concepts
One lead-in sentence, then exactly 15 terms in strict alphabetical order, each as one line: [[LI]] **a. Term:** definition of 35 to 45 words ending with how the term is used in this study. Letters a to o. Include the dependent variable, every independent variable (with abbreviation) and the main sector and case study concepts.`;
  } },

  c2a: { words: 3100, t: (bp, S) => {
    const post = bp.design === "expost";
    return `Write the first half of CHAPTER TWO: REVIEW OF RELATED LITERATURE: about 3,100 words, using exactly this skeleton. The rest of the chapter is written separately, so stop after 2.2.5.

[[CH]] CHAPTER TWO
[[CT]] REVIEW OF RELATED LITERATURE
[[H2]] 2.1 Conceptual Framework
One paragraph of about 60 words introducing the framework.
[[H3]] 2.1.1 Overview of ${bp.construct} in the ${STUDY.titleCase(sectorRef(bp))}
3 paragraphs of 110 to 125 words.
[[H3]] 2.1.2 Dimensions of ${bp.construct} (Independent Variables)
One lead-in paragraph of about 60 words, then ${bp.ivs.length} paragraphs of 120 to 140 words, one per independent variable in order, each beginning with a bold lead: **${bp.ivs[0].name} (${bp.ivs[0].abbr}):** and so on for the others. Define it, explain how it is practised, and state its link with ${bp.dv.name}.
[[H3]] 2.1.3 ${bp.dv.name} (Dependent Variable)
2 paragraphs of 100 words, then the sentence "The study considers the following indicators:" and three lines [[BL]] **Indicator name:** explanation of 25 to 35 words (choose the three indicators that best measure ${bp.dv.name}${post ? ", which must be figures obtainable from annual reports" : ""}), then one closing paragraph of about 60 words.
[[H3]] 2.1.4 Theoretical Linkage Between ${bp.construct} and ${bp.dv.name}
One lead-in paragraph of about 60 words, then ${bp.ivs.length} paragraphs of 110 to 125 words, one per independent variable, opening with First, Second, Third and Finally in that order.
[[H3]] 2.1.5 Control Variable: ${bp.controlName}
One paragraph of 80 words explaining why ${bp.controlName.toLowerCase()} is controlled for.
[[H2]] 2.2 Theoretical Framework
One paragraph of about 40 words.
${bp.theories.map((t, k) => `[[H3]] 2.2.${k + 1} ${t.name}\nParagraph 1 (about 85 words): origin and proponent (${t.by}). Paragraph 2 (about 80 words): the central idea. The sentence "The key tenets of the theory include:" then three lines [[LI]] **1. Short tenet name:** explanation of 25 to 35 words (then 2. and 3.). Paragraph 3 (about 70 words): the theory in the context of ${sectorRef(bp)}. Paragraph 4 (about 70 words) beginning "The relevance of this theory to the present study lies in ...".`).join("\n")}
[[H3]] 2.2.5 Summary of Theoretical Linkages
One lead-in sentence, then four lines [[BL]] **Theory name:** one sentence of 25 to 30 words linking it to the independent variables and ${bp.dv.name}, then one closing sentence.`;
  } },

  c2b: { words: 3000, t: (bp, S) => {
    const m = bp.ivs.length;
    return `Write the second half of CHAPTER TWO: about 3,000 words, using exactly this skeleton. Do not repeat the chapter or title lines; continue straight from section 2.2.5, which is already written.

[[H2]] 2.3 Empirical Review
One paragraph of about 60 words saying the review is organised by the research objectives and mainly uses Nigerian evidence.
${bp.ivs.map((v, j) => `[[H3]] 2.3.${j + 1} ${v.name} and ${bp.dv.name}\n4 to 6 paragraphs of about 85 words. Each discusses one or two named studies in the form: Authors (Year) investigated ..., used ... (design, sample, tool), and found ... Mix Nigerian and international studies from 2008 to 2024. Close with one sentence on what the evidence means for this study.`).join("\n")}
[[H3]] 2.3.${m + 1} Summary of Empirical Evidence
One lead-in sentence, then ${m} paragraphs of about 55 words (one per independent variable) and a closing sentence.
[[TC]] Table 2.1: Summary of Empirical Review
[[TB open w=17,15,20,28,20 split=7]]
Author(s) and Year | Location or Context | Methodology | Key Findings | Gap Identified
(one row per study discussed in 2.3, between 14 and 21 rows. Location or Context: 2 to 6 words. Methodology: 10 to 20 words naming the design, sample and tool. Key Findings: 20 to 35 words. Gap Identified: 12 to 20 words on what the study did not cover that this study does.)
[[/TB]]
[[TS]] Source: Researcher’s compilation (2026).
[[H2]] 2.4 Summary of Literature and Knowledge Gaps
8 paragraphs of 80 to 90 words: what the literature agrees on; where studies disagree; the gaps in terms of sector, location, period, variables and method; how the present study fills them; and how it is positioned against the theories in 2.2. Write the paragraphs on gaps so that they begin First, Second, Third and Fourth in that order. Close with a paragraph beginning "Against this background, ...".

CITATION RULES: only studies and authors you are highly confident exist. Do not invent sample sizes or findings that you do not know; describe what is generally established when unsure. Every study in Table 2.1 must be discussed in 2.3 and vice versa.`;
  } },

  c3: { words: 2400, t: (bp, S) => bp.design === "expost" ? `Write CHAPTER THREE: METHODOLOGY (ex post facto): about 2,300 words in about 28 paragraphs, using exactly this skeleton. {{...}} lines are placeholders.

[[CH]] CHAPTER THREE
[[CT]] METHODOLOGY
[[H2]] 3.1 Introduction
One paragraph of about 90 words previewing the chapter.
[[H2]] 3.2 Research Design
2 paragraphs of about 115 words: the study adopted an ex post facto design because the data already exist in published annual reports and the researcher cannot manipulate them; explain the panel (pooled firm-year) structure and why it suits the objectives.
[[H2]] 3.3 Population of the Study
One paragraph of about 100 words: the population is the ${S.popFirms} firms in the group named in the brief that were listed in 2025.
[[H2]] 3.4 Sample Size and Sampling Technique
One paragraph of about 120 words: purposive sampling of ${S.k} firms that met three criteria (listed throughout ${S.start} to ${S.end}; published complete annual reports for every year; not delisted, merged or suspended). State that the ${S.k} firms over ${S.T} years give ${S.N} firm-year observations.
{{T3_FIRMS}}
One sentence referring to Table 3.2.
[[H2]] 3.5 Sources and Method of Data Collection
3 paragraphs of about 90 words: secondary data from audited annual reports and accounts, NGX publications and company websites; the period; extraction by content analysis into a data sheet; why audited statements are reliable.
[[H2]] 3.6 Description of Research Variables
One lead-in paragraph of about 50 words, then ${bp.ivs.length + 1} paragraphs of about 45 words, each starting with a bold lead: ${bp.ivs.map(v => "**" + v.name + " (" + v.abbr + "):**").join(", ")} and **${bp.dv.name} (${bp.dv.abbr}):**, then a paragraph on **Firm Size (SIZE):** as the control variable.
{{T3_VAR}}
[[H2]] 3.7 Model Specification
One paragraph of about 70 words introducing the model.
{{MODEL}}
One paragraph of about 90 words defining each symbol (it means firm i in year t; beta zero is the intercept; the other betas are coefficients; epsilon is the error term).
[[H2]] 3.8 Method of Data Analysis
[[H3]] 3.8.1 Descriptive Statistics and Correlation Analysis
One paragraph of about 90 words.
[[H3]] 3.8.2 Regression Analysis
One paragraph of about 100 words: pooled OLS with heteroskedasticity-robust standard errors, significance at 5 per cent.
[[H3]] 3.8.3 Diagnostic Tests
One paragraph of about 110 words: variance inflation factor (values below 10 acceptable), Breusch-Pagan test for heteroskedasticity, Durbin-Watson statistic for autocorrelation.
[[H2]] 3.9 Validity and Reliability of the Data
2 paragraphs of about 85 words.
[[H2]] 3.10 Decision Rule
One paragraph of about 90 words: reject the null hypothesis when the p-value is below 0.05, otherwise do not reject.` : `Write CHAPTER THREE: METHODOLOGY (questionnaire survey): about 2,400 words in about 31 paragraphs, using exactly this skeleton. {{...}} lines are placeholders.

[[CH]] CHAPTER THREE
[[CT]] METHODOLOGY
[[H2]] 3.1 Introduction
One paragraph of about 90 words previewing the sections.
[[H2]] 3.2 Research Design
3 paragraphs of about 115 words: (1) a descriptive survey design, why it suits the problem, data collected from respondents with a structured questionnaire without manipulating variables; (2) how the design allows the relationship between each independent variable and the dependent variable to be examined; (3) beginning "In addition to the survey design, the study also made use of an ex post facto approach in respect of the secondary financial data taken from the records of ${bp.orgShort}, where available, since such data relate to events that had already occurred ..."
[[H2]] 3.3 Area of the Study
One paragraph of about 80 words: the organisation, its location, structure and why it was chosen.
[[H2]] 3.4 Population of the Study
2 paragraphs of about 85 words: the population is ${S.N} persons in these groups: ${S.strata.map((s, i) => s + " (" + S.pop[i] + ")").join(", ")}. Say why only these groups were included and who was excluded.
[[H2]] 3.5 Sample Size and Sampling Technique
One paragraph of about 70 words introducing the Taro Yamane formula at a 5% margin of error and 95% confidence level.
{{EQ_TARO}}
One paragraph of about 130 words: the sample of ${S.n} drawn from ${S.N}, and stratified random sampling in proportion to the size of each group.
{{T3_SAMPLE}}
One sentence referring to Table 3.2.
[[H2]] 3.6 Sources and Nature of Data
3 paragraphs of about 80 words: primary data, secondary data, and the cross-sectional nature of the data.
[[H2]] 3.7 Method of Data Collection
3 paragraphs of about 60 words: administering the questionnaire (${S.n} copies, hand delivered and retrieved); interviews as a complement; ethical considerations (consent, confidentiality, voluntary participation).
[[H2]] 3.8 Description of Research Variables
One lead-in paragraph of about 45 words, then ${bp.ivs.length + 1} paragraphs of about 40 words each beginning with a bold lead: ${bp.ivs.map(v => "**" + v.name + " (" + v.abbr + "):**").join(", ")} and **${bp.dv.name}:**
{{T3_VAR}}
One paragraph of about 50 words on the control variable (${bp.controlName}).
[[H2]] 3.9 Research Instrument
2 paragraphs of about 95 words: a structured questionnaire; Section A for demographic information; Section B in parts arranged in the same order as the objectives (one part per independent variable, then ${bp.dv.name}), each with four statements on a 4-point Likert scale (Strongly Agree 4, Agree 3, Disagree 2, Strongly Disagree 1). The questionnaire is in Appendix A.
[[H2]] 3.10 Validity and Reliability of the Research Instrument
5 paragraphs of about 85 words: face validity; content validity checked by the supervisor and other lecturers; a pilot study of ${S.pilot} respondents from a similar organisation outside the sample; Cronbach's alpha of ${STUDY.f2(S.alpha)}, above the 0.70 threshold; and the conclusion that the instrument was reliable.
[[H2]] 3.11 Method of Data Analysis
[[H3]] 3.11.1 Descriptive Statistics
One paragraph of about 100 words: frequency counts, simple percentages and mean scores; the weights 4, 3, 2 and 1; the criterion mean of 2.50; "Agreed" at 2.50 and above, "Disagreed" below it.
[[H3]] 3.11.2 Inferential Statistics and Decision Rule
One paragraph of about 70 words: the Chi-square test of goodness of fit on the response to the last statement of each variable, at the 5% level.
{{EQ_CHI}}
One paragraph of about 60 words: O is the observed frequency and E the expected frequency, found by dividing the number of respondents by the four response categories.
One paragraph of about 80 words: degrees of freedom 3 (k minus 1), critical value 7.815 at 0.05; reject the null hypothesis when the calculated value is greater than 7.815, otherwise do not reject it.` },

  c4: { words: 2300, t: (bp, S) => {
    const m = bp.ivs.length;
    if (bp.design === "expost") return `Write CHAPTER FOUR: DATA ANALYSIS AND FINDINGS (ex post facto): about 2,300 words, using exactly this skeleton. Every number must come from FACTS. {{...}} lines are placeholders.

[[CH]] CHAPTER FOUR
[[CT]] DATA ANALYSIS AND FINDINGS
[[H2]] 4.1 Descriptive Statistics
One lead-in paragraph of about 60 words,
{{T4_DESC}}
then 2 paragraphs of about 100 words interpreting the means, spread and range of the variables.
[[H2]] 4.2 Correlation Analysis
One lead-in sentence,
{{T4_CORR}}
then 2 paragraphs of about 100 words on the strength and direction of the relationships and the absence of very high correlations among the independent variables.
[[H2]] 4.3 Regression Analysis
One lead-in paragraph of about 60 words,
{{T4_REG}}
then ${m + 1} paragraphs of about 90 words: the explanatory power (R squared, adjusted R squared) and the F-statistic; then one paragraph per independent variable with its coefficient, p-value and meaning; and the control variable.
[[H2]] 4.4 Diagnostic Tests
[[H3]] 4.4.1 Multicollinearity
{{T4_VIF}}
One paragraph of about 80 words.
[[H3]] 4.4.2 Heteroskedasticity and Autocorrelation
{{T4_DIAG}}
One paragraph of about 90 words.
[[H2]] 4.5 Test of Hypotheses
One lead-in paragraph of about 60 words (5% level, p-value rule),
{{T4_HYP}}
then, for each hypothesis in turn:
${bp.ivs.map((v, j) => `[[H3]] 4.5.${j + 1} Hypothesis ${STUDY.ordinal[j]}\n{{HYP_${j + 1}}}\nOne paragraph of about 80 words with the coefficient, p-value, decision and meaning.`).join("\n")}
[[H2]] 4.6 Discussion of Findings
${m} paragraphs of about 120 words (one per hypothesis) linking each result to Chapter Two (name the theory and one or two studies already cited in the text so far), then one closing paragraph of about 90 words.
[[H2]] 4.7 Summary of Chapter
One paragraph of about 90 words.`;
    return `Write CHAPTER FOUR: DATA PRESENTATION, ANALYSIS AND INTERPRETATION OF RESULTS (survey): about 2,300 words, using exactly this skeleton. Every number must come from FACTS. Every {{...}} line is a placeholder for a finished table.

[[CH]] CHAPTER FOUR
[[CT]] DATA PRESENTATION, ANALYSIS AND INTERPRETATION OF RESULTS
[[H2]] 4.1 Introduction
One paragraph of about 90 words outlining the chapter.
[[H2]] 4.2 Presentation of Questionnaire Return Rate
One paragraph of about 55 words,
{{T4_RETURN}}
then one paragraph of about 70 words interpreting it.
[[H2]] 4.3 Demographic Characteristics of Respondents
One lead-in sentence. Then, in this order, each table followed by one paragraph of about 55 words interpreting it: {{T4_GENDER}} then {{T4_AGE}} then {{T4_QUAL}} then {{T4_DEPT}} then {{T4_YEARS}}.
[[H2]] 4.4 Analysis of Data Based on Research Questions
One paragraph of about 70 words on the 4-point scale, the weights and the criterion mean of 2.50.
${bp.ivs.map((v, j) => `[[H3]] 4.4.${j + 1} Research Question ${STUDY.ordinal[j]}\nThe research question in its exact words, then\n{{T4_IV${j + 1}}}\nthen 2 paragraphs of about 90 words: the grand mean and decision, the highest and lowest item means, and the answer to the research question.`).join("\n")}
[[H3]] 4.4.${m + 1} ${bp.dv.name} of ${bp.orgShort}
{{T4_DV}}
One paragraph of about 80 words.
[[H2]] 4.5 Test of Hypotheses
One paragraph of about 80 words: Chi-square at the 5% level, degrees of freedom 3, critical value 7.815, applied to the response to the last statement of each variable.
${bp.ivs.map((v, j) => `[[H3]] 4.5.${j + 1} Hypothesis ${STUDY.ordinal[j]}\n{{HYP_${j + 1}}}\n{{T4_CHI${j + 1}}}\nOne paragraph of about 90 words stating the calculated value, degrees of freedom, critical value, the decision and its meaning.`).join("\n")}
[[H2]] 4.6 Discussion of Findings
${m} paragraphs of about 120 words (one per hypothesis) linking each result to Chapter Two (name the theory and one or two studies already cited in the text so far), then one closing paragraph of about 90 words.`;
  } },

  c5: { words: 2300, t: (bp, S) => `Write CHAPTER FIVE: SUMMARY, CONCLUSION AND RECOMMENDATIONS: about 2,300 words, using exactly this skeleton. Use the results in FACTS and the earlier text. Do not introduce new numbers.

[[CH]] CHAPTER FIVE
[[CT]] SUMMARY, CONCLUSION AND RECOMMENDATIONS
[[H2]] 5.1 Summary of the Study
3 paragraphs of about 100 words: the problem and objectives; the methodology (design, ${bp.design === "expost" ? "sample of firms and period" : "population, sample, instrument"}, analysis); the structure of the chapters.
[[H2]] 5.2 Summary of Findings
One lead-in sentence, then ${bp.ivs.length + 1} lines [[LI]] 1. ... (one per hypothesis with its decision, then one on the overall picture), each 35 to 50 words.
[[H2]] 5.3 Conclusion
2 paragraphs of about 110 words.
[[H2]] 5.4 Implications of the Findings
[[H3]] 5.4.1 Implications for Policy
One paragraph of about 90 words (name the relevant regulators).
[[H3]] 5.4.2 Implications for Practice
One paragraph of about 90 words.
[[H3]] 5.4.3 Implications for Academic Literature
One paragraph of about 90 words.
[[H2]] 5.5 Recommendations
One lead-in sentence, then 6 lines [[LI]] 1. ... each a recommendation of 35 to 50 words tied to a finding.
[[H2]] 5.6 Contribution to Knowledge
One paragraph of about 110 words.
[[H2]] 5.7 Limitations of the Study
One lead-in sentence, then 4 or 5 lines [[LI]] 1. ... of about 35 words (sample size, scope, data quality, period, generalisability).
[[H2]] 5.8 Suggestions for Further Research
One lead-in sentence, then 4 lines [[LI]] 1. ... of about 35 words.
[[H2]] 5.9 Chapter Summary
One paragraph of about 80 words.` },

  refs: { words: 1700, t: (bp, S, f, cites) => `Write the REFERENCES list: 30 to 40 entries in ${f.cite || "APA 7th edition"} style, in strict alphabetical order by first author's surname, each on its own line as [[RF]] entry. Use __double underscores__ for journal names with volume, and for book titles.
Include an entry for every in-text citation below whenever you are confident the work exists. Where unsure of volume, issue or pages, leave the detail out rather than guess, and end that entry with [verify details]. Then add well known textbooks and authorities relevant to the topic (only ones you are sure exist) until you reach at least 30 entries.
IN-TEXT CITATIONS FOUND IN THE PROJECT: ${cites && cites.length ? cites.join("; ") : "(none detected)"}` },
};
const SEC_ORDER = Object.keys(SEC);

/* ---------- accounts: who is asking, and have they paid? (Supabase, using the student's own token) ---------- */
const SB_URL = (process.env.SUPABASE_URL || "https://wcikankedtelqbojzjdm.supabase.co").replace(/\/+$/, "");
const SB_KEY = process.env.SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndjaWthbmtlZHRlbHFib2p6amRtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE4NzQ4ODAsImV4cCI6MjEwNzQ1MDg4MH0.lo1ZscA3uVBsggtxHW9U2YPPDhQAWYa3pATioq83wQ4";
const FREE_SECTIONS = ["c1"]; // everything else needs a paid plan
async function authUser(req) {
  const m = /^Bearer\s+(\S+)$/.exec(String(req.headers.authorization || ""));
  if (!m) return { status: 401, error: "Please sign in to write your project." };
  try {
    const r = await fetch(SB_URL + "/auth/v1/user", { headers: { apikey: SB_KEY, Authorization: "Bearer " + m[1] } });
    if (r.status === 401 || r.status === 403) return { status: 401, error: "Your session expired. Please sign in again." };
    if (!r.ok) return { status: 503, error: "Could not check your account. Try again shortly." };
    const u = await r.json();
    if (!u || !u.id) return { status: 401, error: "Please sign in to write your project." };
    return { user: { id: u.id, token: m[1] } };
  } catch (e) { return { status: 503, error: "Could not check your account. Try again shortly." }; }
}
async function isPaid(user) {
  try {
    const r = await fetch(SB_URL + "/rest/v1/rpc/pj_is_paid", { method: "POST", headers: { apikey: SB_KEY, Authorization: "Bearer " + user.token, "content-type": "application/json" }, body: "{}" });
    if (!r.ok) return null;
    return (await r.json()) === true;
  } catch (e) { return null; }
}

module.exports = async (req, res) => {
    if (req.method === "OPTIONS") { res.statusCode = 204; return res.end(); }
  if (req.method !== "POST") return fail(res, 405, "Method not allowed.");
  if (!AI_KEY) return fail(res, 500, "The Project AI Studio is not set up yet. Please tell the site admin.");


  const body = req.body || {};
  if (body.mode === "topics") return topicsMode(req, res, body); // the topic finder stays open to everyone

  // Everything below needs a signed-in student; paid plans unlock every section.
  const au = await authUser(req);
  if (au.error) return fail(res, au.status, au.error);
  req.pjUser = au.user;
  if (body.mode === "blueprint") return blueprintMode(req, res, body);
  if (SEC[body.section] && !FREE_SECTIONS.includes(body.section)) {
    const paid = await isPaid(au.user);
    if (paid === null) return fail(res, 503, "Could not check your plan. Try again shortly.");
    if (!paid) return fail(res, 402, "Unlock the full draft to keep going.");
  }

  // 2. Validate input (the client can only pick a section id and project details, never free-form prompts)
  const sec = SEC[body.section];
  if (!sec) return fail(res, 400, "Unknown section.");
  const f = body.form || {}, topic = clean(f.topic, 300);
  if (topic.length < 8) return fail(res, 400, "Describe your topic in a sentence.");
  const bp = STUDY.sanitizeBp(body.bp);
  if (!bp) return fail(res, 400, "The project plan is missing. Go back and tap Start again.");
  const level = LEVELS.includes(f.level) ? f.level : LEVELS[1], cite = CITES.includes(f.cite) ? f.cite : CITES[0];
  let S;
  try { S = STUDY.buildStudy(bp, { population: f.population, level, details: f.details }); } catch (e) { console.error("study", e); return fail(res, 400, "The project plan could not be read. Go back and tap Start again."); }
  const prior = String(body.prior || "").slice(-PRIOR_CHARS);
  const cites = (Array.isArray(body.cites) ? body.cites : []).slice(0, 90).map(c => clean(c, 90)).filter(Boolean);

  // 3. Limits: per student and for the whole site (keeps usage inside the free quota)
  if (!checkLimits(req, res)) return;

  // 4. Build the prompt and stream the answer from the AI provider
  const msg = `${brief(bp, S, { level, field: bp.field })}\nCitation style: ${cite}\n\nTASK\n${sec.t(bp, S, { cite, level }, cites)}\n\nPROJECT TEXT WRITTEN SO FAR (for consistency only; do not repeat it):\n${prior || "(nothing yet)"}`;
  let up;
  try { up = await aiCall({ system: sysFor(bp.field), user: msg, max: Math.min(14000, Math.ceil(sec.words * 1.8) + 900), temp: 0.75, stream: true, prefer: SPLIT[body.section] }); }
  catch (e) { return fail(res, 502, "The assistant could not be reached. Try again."); }
  if (!up.ok) {
    console.error("ai section", up.status, await up.text().catch(() => ""));
    return fail(res, up.status === 429 ? 429 : 502, aiErr(up.status) + (up.status === 429 ? " Tap Continue to try again." : ""));
  }


  res.writeHead(200, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" });
  const dec = new TextDecoder(), ex = expander(S.ph);
  let buf = "";
  try {
    for await (const chunk of up.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith("data:")) continue;
        const payload = line.slice(5).trim(); if (payload === "[DONE]") continue;
        let ev; try { ev = JSON.parse(payload); } catch (e) { continue; }
        if (ev.error) throw new Error("upstream");
        const t = ev.choices && ev.choices[0] && ev.choices[0].delta && ev.choices[0].delta.content;
        if (t) { const o = ex.push(t); if (o) res.write(o); }
      }
    }
    const tail = ex.end(); if (tail) res.write(tail);
    res.end();
  } catch (e) { res.write("\n[[ERROR]]"); res.end(); }
};
module.exports.expander = expander; module.exports.SEC_ORDER = SEC_ORDER; module.exports._test = { SEC, SYSTEM, brief };
