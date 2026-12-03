# BrandToPost — Phase 1 Post Assembly & Native-Grade Visual Engine (Zero Visual Editor, 100% Dynamic)

> **Benchmark:** Native (`native.no`) studio-grade cleanliness across single `4:5` visuals and multi-page LinkedIn vector PDFs (`post_0.png`, `post_1.png`, `slice_2_3_text_plate.png`).  
> **Phase 1 Scope:** **ZERO visual editor UI.** **100% dynamic, post-first visual synthesis** (zero rigid layouts or fixed presets). **100% Autonomous Generation from our side** — individual founders do **not** have studio photo libraries, so the pipeline NEVER depends on user-provided or crawled photos (manual `Upload` exists strictly as an optional escape hatch).

---

## 1. Why Native’s Output Looks Unbelievably Clean (Adapted 100% for Individual Personal Branding)

Looking directly at Native’s actual outputs (`post_0.png`, `post_1.png`, `slice_2_3_text_plate.png` in `native.no/`) and adapting them strictly for **individual founders with zero photo library**, four engineering rules create 90% of the visual quality gap:

1. **100% Autonomous Generation (Zero Dependency on User Photos — And Zero Fake AI Faces):**
   - Unlike consumer agencies with studio shoots, individual B2B founders have zero promotional photos. Our backend generates **100% of visuals autonomously**.
   - **Strict Anti-Uncanny Rule:** Never generate fake AI human portraits/stock CEOs (LinkedIn readers spot fake AI people instantly and lose trust). Instead, generate **tactile editorial still-life/object metaphors, minimalist ink sketches, matte geometric typography plates, and vector data/system diagrams**.
2. **Text and Logos Are NEVER Baked Into Diffusion Pixels:**
   - AI image generators create soft raster text, kerning wobble, and occasional spelling slips — especially across a 5–7 page LinkedIn PDF carousel.
   - We generate **strictly text-free visual plates**, then composite **true vector web fonts** and **true vector SVG/PNG marks** via **Cloudflare Browser Rendering (Headless Chromium)** into crisp `1080×1350` retina PNGs or searchable vector LinkedIn PDFs.
3. **Continuous Coordinate Solving (Dynamic Placement Per Image):**
   - Fixed `X/Y` boxes break because rigid coordinates squeeze long copy, overlap subjects, and make posts look repetitive after Day 3.
   - Instead, a **Vision Saliency + Elastic Layout Solver** inspects *each specific generated plate* and computes continuous floating-point placement (`x: 8.2%`, `y: 61.4%`, `w: 54%`), avoiding focal objects, snapping to natural lines, flipping ink color by measured pixel luminance, and scaling typography dynamically.
4. **Ruthless Editorial Restraint (Whitespace Is The Design):**
   - Strict word budgets per frame, zero cluttered boxes/icons, zero cheap drop shadows on light surfaces, crisp 2-font discipline, and subtle cropped geometric marks on text-led carousel slides (like `slice_2_3_text_plate.png`).

> **Phase 2 Bonus:** Because Phase 1 stores every generated post as clean structured JSON (`clean_plate_url + solved_coords + typography + logo_anchor`) and compiles it headlessly (with zero editor UI), building an optional Phase 2 visual editor later plugs directly into the **exact same data model** without rewriting a single line of the Phase 1 visual engine.

---

## 2. End-to-End Post Assembly Pipeline (6 Stages)

```mermaid
flowchart LR
    A["1. Raw Input<br/>(Phone Call / Voice /<br/>Prompt / Inspiration)"] --> B["2. 6-Layer Context Merge<br/>(My Brain + Voice v6 +<br/>Optional Brand DNA +<br/>Hard Guardrails)"]
    B --> C["3. Clean Caption Engine<br/>(Anti-Slop Linter +<br/>50ch Mobile Fold +<br/>Auto 1st Comment)"]
    C --> D["4. Autonomous Art Director<br/>(100% AI-Generated Clean Plates:<br/>Still-Life / Ink Sketch /<br/>Matte Type / Vector SVG — NO TEXT)"]
    D --> E["5. Continuous Placement<br/>& Vector Compiler<br/>(Vision Saliency + Luminance +<br/>Elastic Type + SVG Logo +<br/>Cloudflare Chromium PNG/PDF)"]
    E --> F["6. Vision Art-Director QC<br/>(Score >= 8/10 Gate +<br/>300ms Zero-Cost Re-Solve)"]
```

---

## 3. Part A — Merging All Contexts Into an Absolutely Clean Caption

Every ingredient owns **one strict lane** so layers never fight each other:

| Layer | Source | Controls | Hard Forbidden Boundary |
| :--- | :--- | :--- | :--- |
| **L1 · Raw Input** | Daily AI Phone Call, Voice Note, Guided Prompt, Team Update | **WHAT happened** (story, proof, numbers, angle) | Never diluted into generic advice. |
| **L2 · My Brain (Truth)** | `01 Identity`, `03 Beliefs`, `04 Proof Vault`, `05 Readers`, `07 Notes` | **WHO speaks & TO WHOM** (real anecdotes, contrarian POV, anti-audience) | **Zero fabrication** — never invents fake stories or stats. |
| **L3 · Voice Layer** | `My Brain 02 (Voice v6)` **or** `Cloned Creator Style v6` | **HOW it flows** (`50ch/line` rhythm, hook length, 1–2 line blocks) | **Structure only** — never copies another creator's facts or catchphrases. |
| **L4 · Inspiration** *(Optional)* | 1-click `"Use post"` remix | **Pacing skeleton only** | Zero copied wording. |
| **L5 · Company Brand DNA** *(Checkbox-Gated)* | `Company Brand` (facts, hex palette, fonts, SVG logo) — **ONLY if `Mention BrandToPost` is ON** | **Subtle factual weave (≤20% cap)** + brand visual identity | Completely omitted when unchecked (100% pure individual post). |
| **L6 · Hard Guardrails** | `My Brain 06` + Global Anti-Slop | **Absolute veto** over all layers | Zero banned clichés, zero em dashes (`—`), zero emoji soup, numerals (`7 days`), zero `#keyword` spam. |

**Deterministic Caption Hygiene (Pure TypeScript, `<15ms`):**
- Simulates `50 chars/line` LinkedIn mobile wrapping so the hook lands cleanly **above the 3-line *"…see more"* fold (`~140–210` chars)**.
- Auto-splits any 4+ line paragraph into breathable 1–2 line blocks.
- Automatically moves external URLs out of the post body into the **Auto First Comment (`+1 min`)** via `bundle.social` so LinkedIn never throttles reach.

---

## 4. Part B — Answering All 7 Visual Quality Pillars (Native-Grade, 100% Dynamic)

### Pillar 1: 100% Autonomous Image Generation (Zero User Photos, Zero Fake AI Faces, Zero AI Text)
Because individual founders rarely have usable photography, **100% of visuals are generated autonomously by our backend**. The **Art Director LLM** reads the *finalized* caption + visual identity (Personal Editorial Signature when `Mention BrandToPost` is OFF; Company Brand DNA palette/fonts/logo when ON) and picks dynamically from **4 autonomous visual families** — never a rigid preset menu:

1. **AI Editorial Still-Life / Object Metaphor Plate (`4:5`, `1080×1350`):**
   - **Zero fake AI humans/faces.** Generates grounded, Kinfolk/Cereal-magazine-style real-world objects, workspace scenes, or architectural light studies that visually echo the post's thesis (*e.g., 2 clean ceramic tiles standing apart on warm limestone for a pricing-simplification post; a single closed linen notebook on concrete for a deep-focus post*).
   - Generated via **Google Gemini API (`gemini-nano-banana-2.1`)** with **explicit negative-space steering** (*"subject positioned on upper-right third, wide quiet matte stone surface on lower-left, 35mm shallow depth of field, soft morning window light, **strictly no text, no letters, no words, no people**"*).
2. **AI Editorial Minimalist Ink Sketch Plate (`4:5`):**
   - For abstract B2B lessons, frameworks, and founder stories where photography feels literal — generates a **clean monochrome black-ink editorial illustration** (think *New Yorker* / *Visual Value*) on exact warm paper (`#F5F3EE`) with 1 muted accent and huge open paper margins (**strictly no text**).
   - Because the paper tone matches our Chromium canvas hex exactly, the sketch blends edge-free into vector typography — zero clunky boxes!
3. **Matte Editorial Text Plate With Geometric Framing** *(inspired by Native's `slice_2_3_text_plate.png`)*:
   - Backbone of **LinkedIn PDF Carousel body slides** and bold contrarian posts: matte paper or deep charcoal surface (with subtle micro paper-grain texture) + quiet architectural framing (oversized cropped brand-logo geometry if `Mention BrandToPost` is ON, or ultra-clean hairline rules / subtle founder monogram `AM` if personal-only). Costs `$0`, renders in `<1s`, zero stock-art stink.
4. **Programmatic Vector Data Charts, Comparisons & System Flows (Pure SVG):**
   - Whenever a post centers on **real numbers, before/after shifts, or a step-by-step system** (*"4s → 180ms"*, *"5 tiers → 2 plans (+31%)"*), the Art Director outputs structured data/nodes and Cloudflare Browser Rendering exports an editorial *Financial Times / Linear*-grade vector SVG graphic in exact fonts & colors — **100% accurate numbers, zero AI garbling**.

#### Personal-Only vs. `Mention BrandToPost` Visual Behavior
| Toggle State | Palette & Typography | Visual Mark / Sign-Off |
| :--- | :--- | :--- |
| **`Mention BrandToPost` = OFF** *(Default Personal Post)* | Founder's **Personal Editorial Signature** (e.g., warm paper `#F5F3EE`, obsidian ink `#121210`, 1 muted accent + clean editorial font pair) | Quiet author name (`Arjun Mehta`) or subtle minimal monogram — **no company logo** |
| **`Mention BrandToPost` = ON** | **Company Brand DNA** palette + scraped Brand Display/Body fonts | Real vector **Company SVG/PNG Logo** stamped in quiet corner (`placed, never redrawn`, auto-flipped black/white by luminance) |

---

### Pillar 2: Positioning (Continuous Coordinate Solver — Zero Hardcoded Corners)
Text placement is **never** hardcoded to `X=120, Y=450` or 4 rigid corners. After generating/picking any photo plate, a fast **Vision Analysis pass (`gemini-3.8-flash` / `gemini-3.5-flash-lite`)** returns exact normalized coordinates (`0.0–1.0`):

```json
{
  "subject_box": { "x_min": 0.34, "y_min": 0.08, "x_max": 0.88, "y_max": 0.86 },
  "free_space_box": { "origin_x": 0.06, "origin_y": 0.64, "width": 0.44, "height": 0.28 },
  "leading_line_y": 0.64,
  "best_logo_corner": "top_left",
  "plate_crowded": false
}
```

- **Hard No-Fly Zone (`subject_box`):** Faces, people, and primary objects are mathematically protected. Text is forbidden from colliding with `subject_box`.
- **Automatic Editorial Band Fallback (`plate_crowded: true`):** If a photo is busy edge-to-edge with *no* clean negative space ≥ 25% of the frame, the solver **never** dumps text over clutter — it automatically shifts into a crisp **Bottom Editorial Paper Band** (like Native's `post_0.png`: 78% clean photo on top, 22% matte paper band on bottom holding crisp typography + logo!).
- **Logo Repulsor:** The logo claims `best_logo_corner` (`48px` safe margin) and repels the text container with minimum `48px` clearance.
- **Leading-Line Alignment:** When Vision detects a horizon or table edge (`leading_line_y`), text snaps subtly to that line so it looks *built into* the photograph rather than pasted on top.

---

### Pillar 3: How We Place the Text (Elastic Box + Optical Hierarchy)
- **The Words Shape the Box (Not Vice Versa):**
  - Container width and font size adapt dynamically via continuous clamping:
    $$\text{fontSize} = \text{clamp}\left(38\text{px},\; \frac{\text{boxWidth}}{\sqrt{\text{charCount}}} \times 1.38,\; 78\text{px}\right)$$
  - `2–4 word` punchy hook → massive `70–78px`, tight tracking (`-0.025em`), compressed leading (`1.04`).
  - `9–14 word` narrative headline → calm `44–52px`, balanced leading (`1.12`).
- **Orphan Prevention:** Always applies CSS `text-wrap: balance` so a single awkward word never sits alone on the last line.
- **Strict 3-Tier Typographic Hierarchy (Max 2 Fonts — Never More):**
  1. **Eyebrow** *(optional, 1–3 words)*: `12px` uppercase, wide tracking (`0.12em`), subtle muted ink.
  2. **Headline**: Bold/editorial display font (`Instrument Serif` / `Geist` / `Inter` / scraped Brand Display font), crisp tight tracking.
  3. **Supporting Line / Body**: Clean light/regular grotesque sans (`Inter` / Brand Body font), generous line-height (`1.45`), muted contrast.

---

### Pillar 4: Text Clarity (Guaranteed Readability on Every Single Pixel)
Directly inside the solved `free_space_box`, Node `Sharp` measures the **exact pixel luminance** ($L = 0.299R + 0.587G + 0.114B$) AND **local edge variance (busyness)**:

| Measured Zone Behind Text | Text Ink | Scrim / Shadow Treatment |
| :--- | :--- | :--- |
| **Quiet Light Zone** ($L \ge 135$, low variance — like `post_1.png`) | Deep Obsidian Ink (`#121210`) | **Zero shadow, zero scrim** — pure crisp ink on clean background. |
| **Quiet Dark Zone** ($L < 115$, low variance) | Warm Paper White (`#FAF7F2`) | Subtle clean ambient depth only (`0 2px 10px rgba(0,0,0,0.28)`). |
| **Mid-Tone / Textured Zone** (high edge variance) | Auto-contrast ink | Smooth invisible directional tonal gradient scrim **OR** auto-switch to Bottom Paper Band (`post_0.png`). **Never** an ugly solid rectangle box behind text! |

- **Logo Luminance Flip:** Independently samples the `best_logo_corner` pixels and automatically picks the **black vector logo** on light corners or **white vector logo** on dark corners.

---

### Pillar 5: "Is the Text Enough?" (Strict Word Budgets — Never Cramped, Never Empty)
The #1 difference between an agency graphic and AI clutter is **enforcing tight word budgets BEFORE layout begins**:

| Visual Format | Headline Budget | Supporting / Body Text Budget | Target Whitespace |
| :--- | :--- | :--- | :--- |
| **Single Photo Visual** *(like `post_0` / `post_1`)* | `2–8 words` *(max 52 chars)* | `0–10 words` *(1 short subline max)* | `≥ 35%` quiet space |
| **PDF Slide 1 (Cover Hook)** | `4–10 words` *(max 60 chars)* | `3–7 words` *(e.g. "5 lessons from 200 founder calls")* | `≥ 40%` quiet space |
| **PDF Slides 2..(N-1) (Body)** *(like `slice_2_3_text_plate.png`)* | `2–6 words` *(bold 1–2 lines)* | `25–55 words` split into **2–4 crisp 1–2 line paragraphs** (strictly **1 idea per slide**) | `≥ 35%` open margin |
| **PDF Slide N (Closer)** | `4–10 words` *(1 crisp takeaway)* | Author handle + quiet CTA (`@arjunmehta`) | `≥ 50%` open space |

If the LLM outputs too many words for a slide, the **Text Budget Guard** automatically trims or splits it across an extra slide — it **never** shrinks font size down to unreadable 14px soup!

---

### Pillar 6: LinkedIn Multi-Page Vector PDF Compilation (`Cloudflare Browser Rendering`)
LinkedIn displays uploaded `.pdf` files natively as swipeable document carousels.
- **Compilation Engine:** **Cloudflare Browser Rendering** (Managed Headless Chromium REST API `/screenshot` + `/pdf`) with CSS Paged Media (`@page { size: 1080px 1350px; margin: 0; }`, `deviceScaleFactor: 2`, `waitUntil: "networkidle0"`, `printBackground: true`, `preferCSSPageSize: true`).
- **Cohesive Rhythm Across a 5–7 Page Deck (100% Autonomous, High Editorial Variety):**
  - **Slide 1 (Cover):** 100% AI-generated clean editorial still-life / ink-sketch cover (or bold matte typographic cover) + crisp vector hook + author/brand mark.
  - **Slides 2–5 (Body):** Alternating matte paper plates (like `slice_2_3_text_plate.png`), clean bottom-band plates (AI visual top 78% + crisp paper band bottom 22% like `post_0.png`), and clean SVG stat/flow slides — all locked to the **exact same 2 fonts, 2–3 colors, margins, and subtle page indicator (`02 / 06`)**.
  - **Final Slide (Takeaway):** Minimal closing thesis + quiet author name (`Arjun Mehta`) + optional brand mark.
- **Output:** Single crisp **searchable vector PDF** (`~600 KB–2 MB`), uploaded directly as a LinkedIn Document via `bundle.social` API.

---

### Pillar 7: The Final "Art Director Eyes" QC Gate (Why Users Never See Broken Output)
Before any rendered PNG or PDF slide is saved to the user's post card, we pass **the actual final rendered image** to **`gemini-3.8-flash` (Vision)** for a 1-second ruthless quality audit:

```json
{
  "face_or_subject_overlap": false,
  "logo_collision": false,
  "text_clipped_or_overflowing": false,
  "mobile_readability_pass": true,
  "whitespace_cleanliness_score": 9,
  "fix_action": "none | move_to_bottom_band | tighten_copy | flip_contrast | regenerate_plate"
}
```

- **Why this is a superpower:** Because text and logos are rendered in HTML/CSS via Cloudflare Browser Rendering, if the QC gate says `"move_to_bottom_band"` or `"tighten_copy"`, **fixing and re-rendering takes `~1s` and costs `~$0.00003`** — without ever re-generating the AI image!
- Only visuals scoring **`>= 8/10`** with zero collisions ever reach the user's screen.

---

## 5. Exact Per-Post Cost & Speed Budget (Phase 1)

| Stage | Engine | Latency | Est. Cost |
| :--- | :--- | :--- | :--- |
| **Caption + Structured Slide Copy** | `gemini-4-carbon` *(failover: `gemini-4-neon` / `gemini-3.8-flash`)* | `~2.5s` | `~$0.02–$0.03` |
| **Anti-Slop Linter + Mobile Fold** | Pure TypeScript | `< 15ms` | `$0` |
| **Clean Plate Gen (1–2 AI photos)** | `gemini-nano-banana-2.1` *(1K `$0.0336` / 2K `$0.0504`; 0 needed on matte text plates!)* | `~4–6s` | `~$0.034–$0.05` |
| **Vision Saliency + Luminance** | `gemini-3.5-flash-lite` + Node `Sharp` | `~0.7s` | `~$0.001` |
| **Vector PNG / 6-Page PDF Render** | Cloudflare Browser Rendering (Headless Chromium) | `~1.0–1.5s` | `~$0.00003` |
| **Final Vision Art-Director QC Gate** | `gemini-3.8-flash` (Vision) | `~0.8s` | `~$0.002` |
| **TOTAL (Single Visual OR Full 6-Slide Vector LinkedIn PDF)** | — | **`~7–10s`** | **`~$0.06–$0.09`** |

**Notice that economics win:** Rendering a full **6-page Native-grade vector LinkedIn PDF** costs **`~$0.06`** (versus `$0.40–$0.65` if generating 6 raster AI images!) — AND looks **10× sharper**, has **0.0% spelling errors**, **never warps logos**, and **never breaks**.

---

## 6. Phase 1 User Experience (Zero Editor) → Seamless Phase 2 Upgrade
- **Phase 1 (On the Post Card):** User sees the finished LinkedIn feed preview (caption + crisp `4:5` image or swipeable vector PDF + Auto First Comment). Controls are strictly:
  - **`↻ Regenerate`** (new plate + fresh continuous layout)
  - **`Switch to PDF / Single`**
  - **`Upload`** (attach own photo/screenshot — still gets automatic crisp logo/caption pairing if wanted)
  - **`Remove`** (text-only)
- **Phase 2 (R&D Later):** Because every Phase 1 visual is already saved as clean JSON (`plate + continuous text box + font + color + logo`), adding a lightweight visual editor (`Konva.js` or DOM drag layer) in Phase 2 requires **zero backend rewrite**.

---

## 7. Complete Phase 1 Tool Integrations & Live Pricing

Every tool below maps directly to a live feature in BrandToPost Phase 1 (strictly **LinkedIn-only**, **Individual Personal Profiles**, **Optional Brand DNA**, **Daily AI Phone Call**, and **Zero Visual Editor**):

| Category | Tool / API | Exact Role in BrandToPost Phase 1 | Official Pricing Model | Est. 10 Users / mo | Est. 100 Users / mo |
| :--- | :--- | :--- | :--- | :---: | :---: |
| **LinkedIn Publishing & Analytics** | **`bundle.social` API** *(Locked)* | Personal LinkedIn OAuth, post & PDF carousel publishing, Auto First Comment (`+1m`), webhooks & daily analytics — **unlimited connected accounts & teams** | `$0` Free (3 teams, 20 posts) · **`$100/mo` Pro** (`$90` yr: **10k posts/mo, unlimited accounts**) · `$400/mo` Business (100k posts) | `$0–$100` *(Free in dev, `$100` live)* | **`$100`** |
| **Core Writing & Reasoning LLM** | **Google Gemini API (`gemini-4-carbon`)** *(1 unified `GEMINI_API_KEY` — Anthropic skipped for now)* | LinkedIn Co-Writer, Style Cloner `v6`, Voice-to-Posts fan-out, Team Post Rewriting, Art Director JSON (`low`/`medium` thinking for fast drafts, `high` for style synthesis) | `$4.00` / 1M input · `$20.00` / 1M output (**`$0.20`/1M cached reads = 95% off** · 1M context) | `$35` | `$260` |
| **Vision Saliency & QC Gate** | **Google Gemini API (`gemini-3.8-flash` / `gemini-3.5-flash-lite` — *same key*)** | Subject bounding-box saliency, free-space detection, Final Visual QC Gate (`≥ 8/10`), Brand DNA vision extraction | `3.5-flash-lite`: `$0.25–$0.30 / $1.50–$2.50` per 1M · `3.8-flash`: `$0.75 / $3.75` (`$1.50 / $7.50` from Jan 2027) | `$5` | `$40` |
| **Clean-Plate Image Gen** | **Google Gemini API (`gemini-nano-banana-2.1` — *same key*)** | Generates 100% autonomous, text-free `4:5` editorial still-life & ink-sketch plates (zero people, zero baked text) | **`$0.0336`/img (1K)** · **`$0.0504`/img (2K)** · `$0.0756`/img (4K) via Gemini API | `$8` | `$60` |
| **Vector PNG & LinkedIn PDF Renderer** | **Cloudflare Browser Rendering + Sharp** *(Locked)* | Managed Headless Chromium REST API (`/screenshot` + `/pdf`) for `1080×1350` 2× retina PNGs & searchable vector LinkedIn PDFs + `Sharp` luminance check & exact SVG/PNG logo stamp | **`$0` Free** (10 min/day ≈ 500 renders/day) · **`$5/mo` Paid** (10 hrs/mo ≈ 30k renders, `$0.09/hr` after) · `Sharp` `$0` OSS | `$0` | **`$5`** |
| **Daily AI Phone Call + Live Voice (US-Only)** | **LiveKit Agents + Native US Phone Numbers + `gemini-3.8-live`** *(ElevenLabs parked for scale; zero Twilio needed)* | Scheduled 2-min Daily AI Phone Calls to US (`+1`) numbers, 10-sec voice OTP verification, 30-min missed-call retry & live browser voice interviews (15-min pre-publish preview via Resend email) | LiveKit US number **`$1/mo`** + **`1,000` free agent min/mo**, then `~$0.04–$0.05/min` all-in (US SIP `~$0.01/m` + LiveKit `$0.01/m` + `gemini-3.8-live` `~$0.023/m`) | `$10` | `$130` |
| **Async Voice Transcription** | **Deepgram Nova-3** | Transcribes 2-min **No-Login Executive Phone Links** uploaded to R2 (20× cheaper than live voice minutes) | `$200` free credit, then `$0.0043/min` (`<$0.01` per 2-min clip) | `$0` | `$10` |
| **LinkedIn Scraping (Styles & Feed)** | **Apify** | Public LinkedIn creator scraping (shared cache, up to 250 posts) for Style Cloner, Inspiration feed & onboarding voice scan | Free `$5/mo` credit · Starter `$19/mo` (`$19` included) · Scale `$199/mo` | `$19` | `$75` |
| **Website Brand DNA Crawler** | **Cloudflare Browser Run** *(Primary — same `$0–$5/mo` plan)* + **Firecrawl Free** *(Fallback)* | Optional 8–12 page crawl (`/crawl`, `/screenshot`, `/scrape`) extracting SVG logo, images, fonts, colors & offers; Firecrawl Free (`1,000` cr/mo) only if a site blocks headless crawlers | Cloudflare Browser Run **`$0` extra** · Firecrawl Free **`$0/mo`** (`1,000` cr/mo) | **`$0`** | **`$0`** |
| **Database, Vector Search & Auth** | **Supabase** *(Postgres + `pgvector` + Google Auth)* | All workspace tables, My Brain / Brand DNA `.md` files, semantic Inspiration search & Google/email login | Free tier → Pro **`$25/mo`** (8 GB DB, 100k MAUs, 100 GB storage) | `$25` | `$50` |
| **Web App & Free MCP Server** | **Vercel** | Hosts Next.js web app, API routes, and `https://mcp.brandtopost.com/mcp` (OAuth 2.1 PKCE) | Free Hobby → Pro **`$20/mo`** (1 TB transfer + `$20` included usage) | `$20` | `$25` |
| **Media & Audio Storage** | **Cloudflare R2** | Stores PNGs, LinkedIn PDFs, brand SVG logos, and voice recordings with `$0` egress forever | Free `10 GB/mo` · `$0.015/GB-mo` · **`$0` egress** | `$0` | `$5` |
| **Background Jobs & Cron** | **Trigger.dev** | Daily AI Phone Call cron + 30-min retries, Firecrawl/Apify jobs, exact-minute `bundle.social` scheduling, Auto First Comments | Free (`$5` credit) · Hobby **`$10/mo`** · Pro **`$50/mo`** | `$0–$10` | `$50` |
| **Transactional Email** | **Resend** | Magic links, team review notifications, call recaps | Free (`3,000/mo`) · Pro **`$20/mo`** (50k emails) | `$0` | `$20` |
| **Payments** | **Stripe** | Subscriptions & billing | `$0/mo` fixed (`2.9% + $0.30` per charge) | `$0` | `$0` |
| **TOTAL ESTIMATED MONTHLY BURN** | **All Phase 1 Services Combined (10 Vendors · 1 Unified AI Key)** | — | — | **`~$122` (dev) / `$232` (live)** | **`~$830/mo`** |

### Unit Economics Reality Check
- Consolidating **100% of AI onto 1 Google Gemini API key** (`gemini-4-carbon` + `3.8-flash` + `3.5-flash-lite` + `nano-banana-2.1` + `3.8-live`) eliminates Anthropic billing/key management completely, while `95%` context caching (`$0.20`/1M) keeps Brain & Style context reads ultra-cheap.
- Locking **`bundle.social` Pro (`$100/mo` flat)** saves **`$218/mo` at 100 users** and **`$618/mo` at 500 users** vs. per-account pricing.
- Locking **Cloudflare Browser Run (`$0–$5/mo`)** handles **both** `1080×1350` PNG/PDF rendering **and** Brand DNA website crawling (`/crawl`, `/screenshot`, `/scrape`), eliminating Railway and paid Firecrawl (with Firecrawl Free `1,000` cr/mo as fallback).
- Targeting **USA-only (`+1`) on LiveKit Native US Phone Numbers + `gemini-3.8-live`** eliminates **Twilio** and **US A2P 10DLC SMS registration** completely (10-second verification call via LiveKit + optional 15-min preview via Resend email), saving another **`~$200/mo`** vs. Retell/Twilio.
- At **`$39–$49/mo`** Pro pricing:
  - **100 paying users = `$3,900–$4,900` MRR** vs **`~$830` COGS** → **`~79%–83%` gross margin** even *with* Daily AI Phone Calls and flagship `gemini-4-carbon` reasoning included!
  - **Cost levers if needed:** Cap Daily AI Phone Calls at `2–3 min/call` (weekdays-only default = `~40 min/mo/user`) and stagger morning call times by `2–3` minutes if using ElevenLabs Agents to avoid burst concurrency pricing.

