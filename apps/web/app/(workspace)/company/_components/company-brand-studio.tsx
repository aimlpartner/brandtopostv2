"use client";

import type { WorkspaceCoreState } from "@brandtopost/db";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  addCrawledBrandPageAction,
  addVerifiedBrandStatAction,
  getWorkspaceCoreStateAction,
  recrawlBrandSiteAction,
  saveBrandKnowledgeDocAction,
  toggleCompanyBrandAction,
  updateBrandOverviewAction,
  updateBrandPrimaryHexAction,
  uploadBrandLogoAction,
} from "../../actions";

type BrandDnaPageKey =
  | "overview"
  | "visual"
  | "offers"
  | "icps"
  | "proof"
  | "competitors"
  | "lexicon";

const BRAND_CHAPTERS: Array<{ key: BrandDnaPageKey; label: string }> = [
  { key: "overview", label: "01 · Overview & Positioning" },
  { key: "visual", label: "02 · Visual Identity & Kit" },
  { key: "offers", label: "03 · Products & Pricing" },
  { key: "icps", label: "04 · ICPs & Anti-Audience" },
  { key: "proof", label: "05 · Proof & Case Studies" },
  { key: "competitors", label: "06 · Competitors & Objections" },
  { key: "lexicon", label: "07 · Voice, Lexicon & Docs" },
];

const PRIMARY_SWATCHES = [
  { hex: "#134E8E", label: "Cobalt #134E8E" },
  { hex: "#1B4332", label: "Forest #1B4332" },
  { hex: "#7C2D12", label: "Terracotta #7C2D12" },
  { hex: "#18181B", label: "Obsidian #18181B" },
] as const;

export function CompanyBrandStudio({
  initialState,
}: {
  initialState: WorkspaceCoreState;
}) {
  const router = useRouter();
  const [ws, setWs] = useState<WorkspaceCoreState>(initialState);
  const [activePage, setActivePage] = useState<BrandDnaPageKey>("overview");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Editable overview fields
  const [categoryOneLiner, setCategoryOneLiner] = useState(
    ws.brand.categoryOneLiner
  );
  const [whyNow, setWhyNow] = useState(ws.brand.whyNow);
  const [elevatorPitch, setElevatorPitch] = useState(ws.brand.elevatorPitch);
  const [foundingOrigin, setFoundingOrigin] = useState(ws.brand.foundingOrigin);
  const [softCtas, setSoftCtas] = useState(ws.brand.softCtas);
  const [firstCommentCtas, setFirstCommentCtas] = useState(
    ws.brand.firstCommentCtas
  );

  // Crawl URL & Empty State URL
  const [extraCrawlUrl, setExtraCrawlUrl] = useState("");
  const [emptyStateUrl, setEmptyStateUrl] = useState(
    ws.brand.websiteUrl || "https://brandtopost.com"
  );
  const [customHexInput, setCustomHexInput] = useState(ws.brand.primaryHex);

  // Proof stat form
  const [statMetric, setStatMetric] = useState("");
  const [statContext, setStatContext] = useState("");

  // Raw Brand Docs (.md)
  const docKeys = Object.keys(ws.brand.brandDocs);
  const [activeDocKey, setActiveDocKey] = useState<string>(
    docKeys[0] ?? "brand/overview.md"
  );
  const [docContent, setDocContent] = useState<string>(
    ws.brand.brandDocs[docKeys[0] ?? "brand/overview.md"] ?? ""
  );

  const showToast = (msg: string) => setToastMsg(msg);

  useEffect(() => {
    if (!toastMsg) return;
    const t = window.setTimeout(() => setToastMsg(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMsg]);

  // Realtime SSE updates for background crawl completion
  useEffect(() => {
    const es = new EventSource("/api/onboarding/events");
    es.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(evt.data as string) as {
          table?: string;
        };
        if (parsed.table === "onboarding_runs") {
          startTransition(async () => {
            const fresh = await getWorkspaceCoreStateAction();
            setWs(fresh);
            setCustomHexInput(fresh.brand.primaryHex);
            router.refresh();
          });
        }
      } catch {
        // ignore keepalive frames
      }
    };
    return () => es.close();
  }, [router]);

  const switchPage = (key: BrandDnaPageKey) => {
    setActivePage(key);
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
    }
  };

  const handleToggleBrandMode = () => {
    const nextEnabled = !ws.brand.companyBrandEnabled;
    startTransition(async () => {
      const updated = await toggleCompanyBrandAction({ enabled: nextEnabled });
      setWs(updated);
      router.refresh();
      showToast(
        nextEnabled
          ? `Connected Company Brand DNA (${updated.brand.brandName})`
          : "Switched to Personal-Only mode (My Brain standalone)"
      );
    });
  };

  const handleRescanSite = (urlToCrawl?: string) => {
    const targetUrl = urlToCrawl ?? ws.brand.websiteUrl;
    startTransition(async () => {
      const updated = await recrawlBrandSiteAction({ websiteUrl: targetUrl });
      setWs(updated);
      router.refresh();
      showToast(
        `Crawling ${updated.brand.websiteUrl} via Cloudflare Browser Run / Firecrawl…`
      );
    });
  };

  const handleConnectFromEmpty = (e: FormEvent) => {
    e.preventDefault();
    if (!emptyStateUrl.trim()) return;
    handleRescanSite(emptyStateUrl.trim());
  };

  const handleSaveOverview = () => {
    startTransition(async () => {
      const updated = await updateBrandOverviewAction({
        brandName: ws.brand.brandName,
        categoryOneLiner,
        whyNow,
        elevatorPitch,
        foundingOrigin,
        softCtas,
        firstCommentCtas,
      });
      setWs(updated);
      showToast("Saved Brand DNA positioning & re-indexed embeddings");
    });
  };

  const handleAddCrawledPage = (e: FormEvent) => {
    e.preventDefault();
    if (!extraCrawlUrl.trim()) return;
    startTransition(async () => {
      const updated = await addCrawledBrandPageAction({
        pathOrUrl: extraCrawlUrl.trim(),
      });
      setWs(updated);
      setExtraCrawlUrl("");
      showToast("Indexed extra brand URL into Brand DNA");
    });
  };

  const handleApplyHex = (hex: string) => {
    const normalized = hex.startsWith("#") ? hex : `#${hex}`;
    if (!/^#[0-9A-Fa-f]{6}$/.test(normalized)) {
      showToast("Enter a valid 6-digit hex code (e.g., #134E8E)");
      return;
    }
    setCustomHexInput(normalized.toUpperCase());
    startTransition(async () => {
      const updated = await updateBrandPrimaryHexAction({
        primaryHex: normalized,
      });
      setWs(updated);
      showToast(`Locked primary brand color to ${normalized.toUpperCase()}`);
    });
  };

  const handleLogoFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.type !== "image/svg+xml" && file.type !== "image/png") {
      showToast("Upload an SVG or transparent PNG file");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast("Logo file must be 2MB or smaller");
      return;
    }

    const mimeType: "image/svg+xml" | "image/png" =
      file.type === "image/svg+xml" ? "image/svg+xml" : "image/png";

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) return;
      startTransition(async () => {
        const updated = await uploadBrandLogoAction({
          fileName: file.name,
          mimeType,
          dataUrl,
        });
        setWs(updated);
        showToast(
          `Uploaded ${file.name} to R2 (${updated.brand.logoSvgR2Key ?? "brand/logo"})`
        );
      });
    };
    reader.readAsDataURL(file);
  };

  const handleAddStat = (e: FormEvent) => {
    e.preventDefault();
    if (!statMetric.trim() || statContext.trim().length < 3) {
      showToast("Enter both the verified metric and its source context");
      return;
    }
    startTransition(async () => {
      const updated = await addVerifiedBrandStatAction({
        metric: statMetric.trim(),
        context: statContext.trim(),
      });
      setWs(updated);
      setStatMetric("");
      setStatContext("");
      showToast("Added verified stat to zero-hallucination fact bank");
    });
  };

  const handleSelectDoc = (key: string) => {
    setActiveDocKey(key);
    setDocContent(ws.brand.brandDocs[key] ?? "");
  };

  const handleSaveDoc = () => {
    startTransition(async () => {
      const updated = await saveBrandKnowledgeDocAction({
        docKey: activeDocKey,
        content: docContent,
      });
      setWs(updated);
      showToast(`Saved ${activeDocKey} & re-indexed Brand embeddings`);
    });
  };

  const cleanDomain = ws.brand.websiteUrl
    .replace(/^https?:\/\//i, "")
    .replace(/^www\./i, "")
    .replace(/\/.*$/, "");

  const brandInitial = ws.brand.brandName.charAt(0).toUpperCase() || "B";

  return (
    <section className="flex flex-col h-full overflow-hidden relative">
      <header className="h-14 px-7 border-b border-rule bg-paper flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-[15px] font-semibold text-ink shrink-0">
            Company Brand DNA
          </h1>
          <span className="text-xs text-muted truncate">
            {ws.brand.companyBrandEnabled
              ? `${cleanDomain} · ${ws.brand.crawledPages.length + 6} pages indexed · 7 chapters`
              : "Personal-Only mode active · Company Brand optional"}
          </span>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          {ws.brand.companyBrandEnabled && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => handleRescanSite()}
              className="px-3 py-1.5 bg-paper border border-rule hover:border-ink text-xs font-medium rounded-lg text-ink transition-colors disabled:opacity-60"
            >
              {ws.brand.crawlStatus === "crawling"
                ? "Scanning…"
                : "Re-scan website"}
            </button>
          )}
          <button
            type="button"
            disabled={isPending}
            onClick={handleToggleBrandMode}
            className="px-3 py-1.5 bg-white border border-rule hover:border-ink text-xs font-medium rounded-lg text-ink transition-colors"
          >
            {ws.brand.companyBrandEnabled
              ? "Switch to Personal-Only (No Brand)"
              : "Connect Company Brand"}
          </button>
        </div>
      </header>

      {/* STATE A: FULL MULTI-PAGE COMPANY BRAND DNA OS */}
      {ws.brand.companyBrandEnabled ? (
        <div className="flex-1 flex min-h-0 overflow-hidden">
          {/* Inner Brand Book Chapter Rail (232px) */}
          <aside className="w-[232px] shrink-0 border-r border-rule bg-paper p-4 overflow-y-auto flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center gap-2.5 pb-3.5 border-b border-rule">
                <div
                  className="w-9 h-9 rounded-lg text-white font-serif text-lg font-semibold flex items-center justify-center shrink-0 overflow-hidden"
                  style={{ backgroundColor: ws.brand.primaryHex }}
                >
                  {ws.brand.logoDataUrl ? (
                    <img
                      src={ws.brand.logoDataUrl}
                      alt={ws.brand.brandName}
                      className="w-full h-full object-contain p-1 bg-white"
                    />
                  ) : (
                    brandInitial
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-semibold text-ink truncate">
                    {ws.brand.brandName}
                  </div>
                  <div className="font-mono text-[10px] text-emerald-700 truncate">
                    DNA Completeness: 94%
                  </div>
                </div>
              </div>

              <div className="space-y-0.5">
                <div className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-muted">
                  Brand DNA Pages
                </div>
                {BRAND_CHAPTERS.map((ch) => {
                  const selected = activePage === ch.key;
                  return (
                    <button
                      key={ch.key}
                      type="button"
                      onClick={() => switchPage(ch.key)}
                      className={`w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between transition-colors ${
                        selected
                          ? "font-semibold bg-surface text-ink"
                          : "font-medium text-ink-soft hover:bg-surface/60 hover:text-ink"
                      }`}
                    >
                      <span>{ch.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pt-4 mt-4 border-t border-rule text-[11px] text-muted space-y-1">
              <div className="flex justify-between">
                <span>Crawled pages</span>
                <span className="font-mono text-ink">
                  {ws.brand.crawledPages.length + 6}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Verified stats</span>
                <span className="font-mono text-ink">
                  {ws.brand.verifiedStats.length}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Last sync</span>
                <span className="font-mono text-ink">
                  {ws.brand.crawlStatus === "crawling" ? "Syncing…" : "2h ago"}
                </span>
              </div>
            </div>
          </aside>

          {/* Right Full-Width Editorial Brand DNA Canvas */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-8 py-7 bg-paper"
          >
            <div className="max-w-5xl space-y-8">
              {/* PAGE 01: OVERVIEW, POSITIONING & CRAWLED PAGES */}
              {activePage === "overview" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                        Page 01 / 07
                      </div>
                      <h2 className="serif-display text-3xl font-medium text-ink mt-1">
                        Overview &amp; Category Positioning
                      </h2>
                      <p className="text-xs text-muted mt-1">
                        Click any paragraph below to edit inline — changes
                        immediately update your AI Co-Writer and Team Posts
                        agents.
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] font-medium text-emerald-700">
                        Auto-synced from {cleanDomain}
                      </span>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={handleSaveOverview}
                        className="px-3 py-1 bg-ink hover:bg-cobalt text-paper text-xs font-medium rounded-lg transition-colors"
                      >
                        Save overview
                      </button>
                    </div>
                  </div>

                  {/* Brand Core Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-10 gap-y-6">
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Category &amp; One-Liner
                      </div>
                      <textarea
                        rows={3}
                        value={categoryOneLiner}
                        onChange={(e) => setCategoryOneLiner(e.target.value)}
                        onBlur={handleSaveOverview}
                        className="w-full text-[14px] text-ink font-medium leading-relaxed bg-transparent border-b border-transparent focus:border-ink focus:outline-none resize-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Why Now (Market Shift)
                      </div>
                      <textarea
                        rows={3}
                        value={whyNow}
                        onChange={(e) => setWhyNow(e.target.value)}
                        onBlur={handleSaveOverview}
                        className="w-full text-[13.5px] text-ink-soft leading-relaxed bg-transparent border-b border-transparent focus:border-ink focus:outline-none resize-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Elevator Pitch (30s)
                      </div>
                      <textarea
                        rows={4}
                        value={elevatorPitch}
                        onChange={(e) => setElevatorPitch(e.target.value)}
                        onBlur={handleSaveOverview}
                        className="w-full text-[13.5px] text-ink-soft leading-relaxed bg-transparent border-b border-transparent focus:border-ink focus:outline-none resize-none"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Founding Origin Story
                      </div>
                      <textarea
                        rows={4}
                        value={foundingOrigin}
                        onChange={(e) => setFoundingOrigin(e.target.value)}
                        onBlur={handleSaveOverview}
                        className="w-full text-[13.5px] text-ink-soft leading-relaxed bg-transparent border-b border-transparent focus:border-ink focus:outline-none resize-none"
                      />
                    </div>
                  </div>

                  {/* Strategic Narrative Table */}
                  <div className="pt-6 border-t border-rule space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Strategic Narrative (Old Game vs. Our Shift)
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-rule text-muted">
                            <th className="py-2.5 pr-4 font-medium w-1/4">
                              Dimension
                            </th>
                            <th className="py-2.5 px-4 font-medium w-3/8">
                              Old Broken Way
                            </th>
                            <th className="py-2.5 pl-4 font-medium text-ink w-3/8">
                              The {ws.brand.brandName} Shift
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-rule/70 text-[13px]">
                          <tr>
                            <td className="py-3 pr-4 font-medium text-ink">
                              Ideation &amp; Capture
                            </td>
                            <td className="py-3 px-4 text-muted">
                              Staring at blank prompt boxes or recycling viral
                              templates
                            </td>
                            <td className="py-3 pl-4 text-ink">
                              Unlimited $0 voice interviews + 2-min no-login
                              exec phone links
                            </td>
                          </tr>
                          <tr>
                            <td className="py-3 pr-4 font-medium text-ink">
                              Voice Quality
                            </td>
                            <td className="py-3 px-4 text-muted">
                              Robotic ChatGPT essays packed with em dashes,
                              emojis &amp; &ldquo;Delve&rdquo;
                            </td>
                            <td className="py-3 pl-4 text-ink">
                              Dual-DNA separation + compiled style specs + 12
                              deterministic anti-slop rules
                            </td>
                          </tr>
                          <tr>
                            <td className="py-3 pr-4 font-medium text-ink">
                              LinkedIn Visuals
                            </td>
                            <td className="py-3 px-4 text-muted">
                              Raw AI image-gen with misspelled text and
                              off-brand colors
                            </td>
                            <td className="py-3 pl-4 text-ink">
                              Autonomous 4:5 clean plates + deterministic
                              HTML-to-PDF vector carousels
                            </td>
                          </tr>
                          <tr>
                            <td className="py-3 pr-4 font-medium text-ink">
                              Publishing Safety
                            </td>
                            <td className="py-3 px-4 text-muted">
                              Risky Chrome scraping extensions &amp; accidental
                              auto-publishing
                            </td>
                            <td className="py-3 pl-4 text-ink">
                              Official API via bundle.social + inert Planned vs.
                              live Scheduled states + MCP confirm gate
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Crawled Website Pages Audit */}
                  <div className="pt-6 border-t border-rule space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Indexed Source Pages ({ws.brand.crawledPages.length})
                        </div>
                        <div className="text-xs text-muted mt-0.5">
                          Every page crawled to build this Brand DNA — add extra
                          URLs anytime.
                        </div>
                      </div>
                      <form
                        onSubmit={handleAddCrawledPage}
                        className="flex items-center gap-2"
                      >
                        <input
                          type="text"
                          value={extraCrawlUrl}
                          onChange={(e) => setExtraCrawlUrl(e.target.value)}
                          placeholder="/case-studies or https://..."
                          className="clean-input rounded-lg px-3 py-1.5 text-xs w-56 text-ink"
                        />
                        <button
                          type="submit"
                          disabled={isPending}
                          className="px-3 py-1.5 bg-ink text-paper text-xs font-medium rounded-lg"
                        >
                          + Crawl URL
                        </button>
                      </form>
                    </div>
                    <div className="divide-y divide-rule/70 border-y border-rule text-xs">
                      {ws.brand.crawledPages.map((page) => (
                        <div
                          key={page.path}
                          className="py-2.5 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                        >
                          <span className="sm:col-span-3 font-mono text-ink font-medium">
                            {page.path}
                          </span>
                          <span className="sm:col-span-5 text-ink-soft">
                            {page.scope}
                          </span>
                          <span className="sm:col-span-2 font-mono text-muted">
                            {page.tokens} tok
                          </span>
                          <span className="sm:col-span-2 font-mono text-emerald-700 sm:text-right">
                            {page.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-4 flex justify-end">
                    <button
                      type="button"
                      onClick={() => switchPage("visual")}
                      className="text-xs font-medium text-ink hover:text-cobalt"
                    >
                      Next: 02 · Visual Identity &amp; Kit →
                    </button>
                  </div>
                </div>
              )}

              {/* PAGE 02: VISUAL IDENTITY & BRAND KIT */}
              {activePage === "visual" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                        Page 02 / 07
                      </div>
                      <h2 className="serif-display text-3xl font-medium text-ink mt-1">
                        Visual Identity &amp; Brand Kit
                      </h2>
                      <p className="text-xs text-muted mt-1">
                        Locked strictly into every generated LinkedIn PDF
                        carousel, quote card, and comparison graphic.
                      </p>
                    </div>
                    <span className="text-[11px] font-medium text-emerald-700">
                      ✓ Brand colors confirmed
                    </span>
                  </div>

                  {/* Logo Assets + Real R2 Upload */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                          Logo Marks &amp; Watermark Stamp
                        </div>
                        {ws.brand.logoSvgR2Key && (
                          <div className="text-[10.5px] font-mono text-emerald-700 mt-0.5">
                            Stored in R2: {ws.brand.logoSvgR2Key}
                          </div>
                        )}
                      </div>
                      <div>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept=".svg,.png,image/svg+xml,image/png"
                          onChange={handleLogoFileChange}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => fileInputRef.current?.click()}
                          className="text-xs font-medium text-cobalt hover:underline"
                        >
                          + Upload new SVG / PNG (≤ 2MB)
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div className="p-5 rounded-xl bg-white border border-rule flex flex-col justify-between gap-4">
                        <div
                          className="w-12 h-12 rounded-xl text-white font-serif text-2xl font-semibold flex items-center justify-center overflow-hidden"
                          style={{ backgroundColor: ws.brand.primaryHex }}
                        >
                          {ws.brand.logoDataUrl ? (
                            <img
                              src={ws.brand.logoDataUrl}
                              alt={ws.brand.brandName}
                              className="w-full h-full object-contain p-1.5 bg-white"
                            />
                          ) : (
                            brandInitial
                          )}
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-ink">
                            Primary Square Mark
                          </div>
                          <div className="text-[11px] text-muted mt-0.5">
                            Used for circular graphic stamp (x 86%, y 11%)
                          </div>
                        </div>
                      </div>

                      <div className="p-5 rounded-xl bg-ink text-paper flex flex-col justify-between gap-4">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-full bg-white text-ink font-serif text-base font-bold flex items-center justify-center overflow-hidden">
                            {ws.brand.logoDataUrl ? (
                              <img
                                src={ws.brand.logoDataUrl}
                                alt={ws.brand.brandName}
                                className="w-full h-full object-contain p-1"
                              />
                            ) : (
                              brandInitial
                            )}
                          </span>
                          <span className="text-xs font-semibold tracking-[0.18em] uppercase">
                            {ws.brand.brandName}
                          </span>
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-paper">
                            Inverted Dark Lockup
                          </div>
                          <div className="text-[11px] text-paper/65 mt-0.5">
                            Used on Dark Obsidian &amp; Brand Color slides
                          </div>
                        </div>
                      </div>

                      <div className="p-5 rounded-xl bg-surface border border-rule flex flex-col justify-between gap-4">
                        <div className="flex items-center gap-2.5">
                          <span className="w-8 h-8 rounded-full bg-ink text-paper font-serif text-base font-bold flex items-center justify-center overflow-hidden">
                            {ws.brand.logoDataUrl ? (
                              <img
                                src={ws.brand.logoDataUrl}
                                alt={ws.brand.brandName}
                                className="w-full h-full object-contain p-1 bg-white"
                              />
                            ) : (
                              brandInitial
                            )}
                          </span>
                          <span className="text-xs font-semibold tracking-[0.18em] uppercase text-ink">
                            {ws.brand.brandName}
                          </span>
                        </div>
                        <div>
                          <div className="text-xs font-semibold text-ink">
                            Monochrome Editorial Lockup
                          </div>
                          <div className="text-[11px] text-muted mt-0.5">
                            Used on Light Editorial Paper graphics
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Complete Color Token System */}
                  <div className="pt-6 border-t border-rule space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Brand Color Tokens (Click Primary Swatches to Test Live)
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-muted">
                          Primary Accent:
                        </span>
                        {PRIMARY_SWATCHES.map((sw) => {
                          const selected =
                            ws.brand.primaryHex.toUpperCase() === sw.hex;
                          return (
                            <button
                              key={sw.hex}
                              type="button"
                              onClick={() => handleApplyHex(sw.hex)}
                              title={sw.label}
                              className={`w-5 h-5 rounded-full transition-all ${
                                selected
                                  ? "ring-2 ring-offset-1 ring-ink"
                                  : "opacity-85 hover:opacity-100"
                              }`}
                              style={{ backgroundColor: sw.hex }}
                            />
                          );
                        })}
                        <input
                          type="text"
                          value={customHexInput}
                          onChange={(e) => setCustomHexInput(e.target.value)}
                          onBlur={() => handleApplyHex(customHexInput)}
                          maxLength={7}
                          className="clean-input rounded px-2 py-0.5 font-mono text-[11px] w-20 text-ink"
                        />
                      </div>
                    </div>

                    <div className="divide-y divide-rule/70 border-y border-rule text-xs">
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <span
                            className="w-5 h-5 rounded-md shrink-0"
                            style={{ backgroundColor: ws.brand.primaryHex }}
                          />
                          <span className="font-medium text-ink">
                            Primary Brand
                          </span>
                        </div>
                        <span className="font-mono text-muted">
                          {ws.brand.primaryHex}
                        </span>
                        <span className="text-ink-soft text-right">
                          Carousel cover backgrounds, primary visual accents
                        </span>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <span className="w-5 h-5 rounded-md shrink-0 bg-ink" />
                          <span className="font-medium text-ink">
                            Primary Ink / Obsidian
                          </span>
                        </div>
                        <span className="font-mono text-muted">#121210</span>
                        <span className="text-ink-soft text-right">
                          Headlines, dark comparison cards, crisp buttons
                        </span>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <span className="w-5 h-5 rounded-md shrink-0 bg-paper border border-rule" />
                          <span className="font-medium text-ink">
                            Editorial Paper
                          </span>
                        </div>
                        <span className="font-mono text-muted">#F7F6F2</span>
                        <span className="text-ink-soft text-right">
                          Light quote cards, breathing negative space
                        </span>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <span className="w-5 h-5 rounded-md shrink-0 bg-surface border border-rule" />
                          <span className="font-medium text-ink">
                            Secondary Surface
                          </span>
                        </div>
                        <span className="font-mono text-muted">#EAE8E1</span>
                        <span className="text-ink-soft text-right">
                          Diagram comparison boxes, subtle framing
                        </span>
                      </div>
                      <div className="py-2.5 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <span className="w-5 h-5 rounded-md shrink-0 bg-emerald-700" />
                          <span className="font-medium text-ink">
                            Proof Positive
                          </span>
                        </div>
                        <span className="font-mono text-muted">#047857</span>
                        <span className="text-ink-soft text-right">
                          Outlier breakout badges, verified wins, New Way
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Typography & Visual Guardrails */}
                  <div className="pt-6 border-t border-rule grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Typography System
                      </div>
                      <div className="space-y-3">
                        <div className="pb-3 border-b border-rule/70">
                          <div className="text-[11px] font-mono text-muted">
                            DISPLAY SERIF · INSTRUMENT SERIF
                          </div>
                          <div className="serif-display text-2xl text-ink mt-1">
                            Two honest stories beat 30 templates.
                          </div>
                        </div>
                        <div className="pb-3 border-b border-rule/70">
                          <div className="text-[11px] font-mono text-muted">
                            BODY &amp; UI · INTER
                          </div>
                          <div className="text-[13.5px] text-ink mt-1">
                            Crisp, neutral sans-serif for slide explanations and
                            comparison tables.
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] font-mono text-muted">
                            DATA &amp; METRICS · JETBRAINS MONO
                          </div>
                          <div className="font-mono text-xs text-ink mt-1">
                            +38% DEMO BOOKINGS · 4.2x OUTLIER · 180MS
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Visual Rules (Strictly Enforced by Graphics Agent)
                      </div>
                      <ul className="space-y-2 text-[13px] text-ink-soft">
                        <li>
                          <strong className="text-ink">Do:</strong> Render
                          text-heavy carousels via HTML-to-PDF for zero spelling
                          typos.
                        </li>
                        <li>
                          <strong className="text-ink">Do:</strong> Enforce
                          generous 32px+ slide margins and max 22 words per
                          carousel slide.
                        </li>
                        <li>
                          <strong className="text-ink">Do:</strong> Prefer 4:5
                          vertical aspect ratio for LinkedIn mobile feed real
                          estate.
                        </li>
                        <li>
                          <strong className="text-red-800">Don&apos;t:</strong>{" "}
                          Never generate neon cyberpunk brains, glowing AI
                          robots, or stock office handshakes.
                        </li>
                        <li>
                          <strong className="text-red-800">Don&apos;t:</strong>{" "}
                          Never mix unapproved rainbow gradients or off-brand
                          hex codes.
                        </li>
                      </ul>
                    </div>
                  </div>

                  <div className="pt-4 flex justify-between">
                    <button
                      type="button"
                      onClick={() => switchPage("overview")}
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      ← 01 · Overview
                    </button>
                    <button
                      type="button"
                      onClick={() => switchPage("offers")}
                      className="text-xs font-medium text-ink hover:text-cobalt"
                    >
                      Next: 03 · Products &amp; Pricing →
                    </button>
                  </div>
                </div>
              )}

              {/* PAGE 03: PRODUCTS, OFFERS & PRICING */}
              {activePage === "offers" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule">
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                      Page 03 / 07
                    </div>
                    <h2 className="serif-display text-3xl font-medium text-ink mt-1">
                      Products, Offers &amp; Pricing Truth
                    </h2>
                    <p className="text-xs text-muted mt-1">
                      Ground truth for commercial claims when &ldquo;Mention{" "}
                      {ws.brand.brandName}&rdquo; is enabled — prevents
                      hallucinated features or wrong prices.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Pricing Tiers
                    </div>
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-rule text-muted">
                          <th className="py-2 pr-4 font-medium">Plan</th>
                          <th className="py-2 px-4 font-medium">Price</th>
                          <th className="py-2 px-4 font-medium">
                            Included Allowances
                          </th>
                          <th className="py-2 pl-4 font-medium">
                            Primary Wedge
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rule/70 text-[13px]">
                        <tr>
                          <td className="py-3 pr-4 font-semibold text-ink">
                            Free Starter
                          </td>
                          <td className="py-3 px-4 font-mono">$0 / mo</td>
                          <td className="py-3 px-4 text-ink-soft">
                            Unlimited live voice interviews, Free Remote MCP
                            server, 5 visuals/mo
                          </td>
                          <td className="py-3 pl-4 text-ink-soft">
                            Zero-friction habit &amp; Claude/ChatGPT
                            distribution
                          </td>
                        </tr>
                        <tr>
                          <td className="py-3 pr-4 font-semibold text-ink">
                            Pro Solo
                          </td>
                          <td className="py-3 px-4 font-mono">$39 / mo</td>
                          <td className="py-3 px-4 text-ink-soft">
                            Unlimited LinkedIn posts, 20 brand visuals/mo, 30
                            followed creators, Style Cloner
                          </td>
                          <td className="py-3 pl-4 text-ink-soft">
                            Founders &amp; solo consultants shipping 3–5×/week
                          </td>
                        </tr>
                        <tr>
                          <td className="py-3 pr-4 font-semibold text-ink">
                            Team &amp; Agency
                          </td>
                          <td className="py-3 px-4 font-mono">$99 / mo</td>
                          <td className="py-3 px-4 text-ink-soft">
                            5 workspaces, 1-to-N Team Posts, No-Login Exec Voice
                            &amp; Review Links
                          </td>
                          <td className="py-3 pl-4 text-ink-soft">
                            Agencies &amp; B2B marketing teams scaling execs
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="pt-6 border-t border-rule space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Core Feature → Mechanism → Buyer Outcome
                    </div>
                    <div className="divide-y divide-rule/70 border-y border-rule text-[13px]">
                      <div className="py-3 grid grid-cols-1 md:grid-cols-12 gap-3">
                        <div className="md:col-span-3 font-semibold text-ink">
                          10-Min Voice Interviews
                        </div>
                        <div className="md:col-span-4 text-ink-soft">
                          Live browser AI interviewer asks 3–5 probing
                          follow-ups (0 credits)
                        </div>
                        <div className="md:col-span-5 text-ink">
                          Turns 1 raw call into 6 grounded posts packed with
                          real anecdotes
                        </div>
                      </div>
                      <div className="py-3 grid grid-cols-1 md:grid-cols-12 gap-3">
                        <div className="md:col-span-3 font-semibold text-ink">
                          2-Min No-Login Exec Links
                        </div>
                        <div className="md:col-span-4 text-ink-soft">
                          Signed mobile audio link → R2 → Deepgram Nova-3
                          filler-free transcript
                        </div>
                        <div className="md:col-span-5 text-ink">
                          Busy executives record on phone in 120s without ever
                          creating a password
                        </div>
                      </div>
                      <div className="py-3 grid grid-cols-1 md:grid-cols-12 gap-3">
                        <div className="md:col-span-3 font-semibold text-ink">
                          Dual-DNA Brand Blend
                        </div>
                        <div className="md:col-span-4 text-ink-soft">
                          Separates My Brain (Founder voice) from Company Brand
                          DNA (offers/proof)
                        </div>
                        <div className="md:col-span-5 text-ink">
                          Founders promote products in their real tone without
                          sounding like an ad
                        </div>
                      </div>
                      <div className="py-3 grid grid-cols-1 md:grid-cols-12 gap-3">
                        <div className="md:col-span-3 font-semibold text-ink">
                          HTML-to-PDF Carousels
                        </div>
                        <div className="md:col-span-4 text-ink-soft">
                          Deterministic CSS renderer locked to confirmed hex
                          palette + R2 brand logo
                        </div>
                        <div className="md:col-span-5 text-ink">
                          Typo-free, swipeable LinkedIn PDF carousels ready in
                          seconds
                        </div>
                      </div>
                      <div className="py-3 grid grid-cols-1 md:grid-cols-12 gap-3">
                        <div className="md:col-span-3 font-semibold text-ink">
                          LinkedIn Outlier Finder
                        </div>
                        <div className="md:col-span-4 text-ink-soft">
                          Daily creator sync scored by post engagement ÷ creator
                          baseline median
                        </div>
                        <div className="md:col-span-5 text-ink">
                          Spots repeatable 3×–5× breakout structures from niche
                          practitioners
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Approved CTAs */}
                  <div className="pt-6 border-t border-rule space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Approved CTAs &amp; First-Comment Links
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-[13px]">
                      <div className="space-y-1.5">
                        <div className="font-semibold text-ink">
                          Soft Conversational CTAs (In-Post)
                        </div>
                        <textarea
                          rows={3}
                          value={softCtas}
                          onChange={(e) => setSoftCtas(e.target.value)}
                          onBlur={handleSaveOverview}
                          className="w-full text-ink-soft leading-relaxed bg-transparent border-b border-transparent focus:border-ink focus:outline-none resize-none"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <div className="font-semibold text-ink">
                          Direct Link CTAs (Auto First Comment Only)
                        </div>
                        <textarea
                          rows={3}
                          value={firstCommentCtas}
                          onChange={(e) => setFirstCommentCtas(e.target.value)}
                          onBlur={handleSaveOverview}
                          className="w-full text-ink-soft leading-relaxed bg-transparent border-b border-transparent focus:border-ink focus:outline-none resize-none"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 flex justify-between">
                    <button
                      type="button"
                      onClick={() => switchPage("visual")}
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      ← 02 · Visual Identity
                    </button>
                    <button
                      type="button"
                      onClick={() => switchPage("icps")}
                      className="text-xs font-medium text-ink hover:text-cobalt"
                    >
                      Next: 04 · ICPs &amp; Anti-Audience →
                    </button>
                  </div>
                </div>
              )}

              {/* PAGE 04: ICP PERSONAS & ANTI-AUDIENCE */}
              {activePage === "icps" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule">
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                      Page 04 / 07
                    </div>
                    <h2 className="serif-display text-3xl font-medium text-ink mt-1">
                      ICP Personas &amp; Anti-Audience
                    </h2>
                    <p className="text-xs text-muted mt-1">
                      Exact language our buyers use on calls, plus explicit
                      exclusions so generated copy never attracts the wrong
                      crowd.
                    </p>
                  </div>

                  <div className="divide-y divide-rule space-y-6">
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="text-[15px] font-semibold text-ink">
                          Persona 1 · B2B SaaS Founder ($500K–$15M ARR)
                        </div>
                        <span className="text-[11px] font-mono text-cobalt">
                          Primary Buyer · 55% of MRR
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-[13px]">
                        <div>
                          <div className="text-[11px] uppercase text-muted font-medium mb-1">
                            Core Pain
                          </div>
                          <p className="text-ink-soft leading-relaxed">
                            Knows LinkedIn drives inbound pipeline, has 10 sharp
                            stories weekly on customer calls, but freezes in
                            front of a blank doc and hates how ChatGPT makes
                            them sound.
                          </p>
                        </div>
                        <div>
                          <div className="text-[11px] uppercase text-muted font-medium mb-1">
                            Verbatim Quotes They Say
                          </div>
                          <p className="text-ink italic leading-relaxed">
                            &ldquo;I have 14 AI drafts I&apos;m too embarrassed
                            to post.&rdquo;
                            <br />
                            &ldquo;I just want to talk for 2 minutes after a
                            demo.&rdquo;
                          </p>
                        </div>
                        <div>
                          <div className="text-[11px] uppercase text-muted font-medium mb-1">
                            Buying Trigger
                          </div>
                          <p className="text-ink-soft leading-relaxed">
                            Paid ads CAC spiked; sees a competitor founder
                            booking warm inbound demos from LinkedIn posts.
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="pt-6 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="text-[15px] font-semibold text-ink">
                          Persona 2 · LinkedIn Ghostwriting Agency / Strategist
                        </div>
                        <span className="text-[11px] font-mono text-cobalt">
                          Expansion · High LTV
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-[13px]">
                        <div>
                          <div className="text-[11px] uppercase text-muted font-medium mb-1">
                            Core Pain
                          </div>
                          <p className="text-ink-soft leading-relaxed">
                            Busy CEO clients ignore 40-page onboarding docs and
                            miss weekly Zoom calls; maintaining 10 distinct
                            client voices without sounding identical takes
                            hours.
                          </p>
                        </div>
                        <div>
                          <div className="text-[11px] uppercase text-muted font-medium mb-1">
                            Verbatim Quotes They Say
                          </div>
                          <p className="text-ink italic leading-relaxed">
                            &ldquo;My clients won&apos;t log into another SaaS
                            app.&rdquo;
                            <br />
                            &ldquo;Every review happens in messy Slack
                            threads.&rdquo;
                          </p>
                        </div>
                        <div>
                          <div className="text-[11px] uppercase text-muted font-medium mb-1">
                            Buying Trigger
                          </div>
                          <p className="text-ink-soft leading-relaxed">
                            Signs client #5 and hits operational bottleneck
                            sending drafts, approvals, and carousels.
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="pt-6 space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="text-[15px] font-semibold text-ink">
                          Persona 3 · Solo Consultant / Fractional Executive
                        </div>
                        <span className="text-[11px] font-mono text-muted">
                          Self-Serve Pro
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-[13px]">
                        <div>
                          <div className="text-[11px] uppercase text-muted font-medium mb-1">
                            Core Pain
                          </div>
                          <p className="text-ink-soft leading-relaxed">
                            Feast-or-famine pipeline; hates cold DM spam and
                            wants 2–3 authoritative breakdown posts a week to
                            keep inbound retainers warm.
                          </p>
                        </div>
                        <div>
                          <div className="text-[11px] uppercase text-muted font-medium mb-1">
                            Verbatim Quotes They Say
                          </div>
                          <p className="text-ink italic leading-relaxed">
                            &ldquo;I don&apos;t want viral likes from interns —
                            I want 2 VP DMs a month.&rdquo;
                          </p>
                        </div>
                        <div>
                          <div className="text-[11px] uppercase text-muted font-medium mb-1">
                            Buying Trigger
                          </div>
                          <p className="text-ink-soft leading-relaxed">
                            A major client retainer ends and they realize they
                            haven&apos;t posted in 4 months.
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-6 border-t border-rule space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-red-800">
                      ✕ Anti-Audience (Who We Explicitly Do NOT Write For)
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-[13px] text-ink-soft">
                      <div className="py-2 border-b border-rule/70">
                        <strong className="text-ink">
                          ✕ Engagement-Pod &amp; Auto-Comment Chasers
                        </strong>{" "}
                        — We never automate fake comments or put LinkedIn
                        accounts at ban risk.
                      </div>
                      <div className="py-2 border-b border-rule/70">
                        <strong className="text-ink">
                          ✕ 1-Click Mass AI Slop Farms
                        </strong>{" "}
                        — We require real voice, proof, or human angles rather
                        than spamming 100 generic posts.
                      </div>
                      <div className="py-2 border-b border-rule/70">
                        <strong className="text-ink">
                          ✕ Cold DM Automation Spammers
                        </strong>{" "}
                        — {ws.brand.brandName} builds warm inbound authority,
                        not automated inbox spam.
                      </div>
                      <div className="py-2 border-b border-rule/70">
                        <strong className="text-ink">
                          ✕ Vanity-Follower Hobbyists
                        </strong>{" "}
                        — Optimizing for buyer trust &amp; saves, never empty
                        &ldquo;Comment YES&rdquo; bait.
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 flex justify-between">
                    <button
                      type="button"
                      onClick={() => switchPage("offers")}
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      ← 03 · Products &amp; Pricing
                    </button>
                    <button
                      type="button"
                      onClick={() => switchPage("proof")}
                      className="text-xs font-medium text-ink hover:text-cobalt"
                    >
                      Next: 05 · Proof &amp; Case Studies →
                    </button>
                  </div>
                </div>
              )}

              {/* PAGE 05: PROOF, CASE STUDIES & VERIFIED STAT BANK */}
              {activePage === "proof" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                        Page 05 / 07
                      </div>
                      <h2 className="serif-display text-3xl font-medium text-ink mt-1">
                        Verified Proof, Stats &amp; Case Studies
                      </h2>
                      <p className="text-xs text-muted mt-1">
                        Zero-hallucination fact bank — the Co-Writer is strictly
                        restricted to citing only numbers stored here.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Approved Proof Points &amp; Numbers
                      </div>
                      <form
                        onSubmit={handleAddStat}
                        className="flex flex-wrap items-center gap-2"
                      >
                        <input
                          type="text"
                          value={statMetric}
                          onChange={(e) => setStatMetric(e.target.value)}
                          placeholder="Metric (e.g., 4.2x replies)"
                          className="clean-input rounded-lg px-2.5 py-1.5 text-xs w-36 text-ink"
                        />
                        <input
                          type="text"
                          value={statContext}
                          onChange={(e) => setStatContext(e.target.value)}
                          placeholder="Context / proof source..."
                          className="clean-input rounded-lg px-2.5 py-1.5 text-xs w-56 text-ink"
                        />
                        <button
                          type="submit"
                          disabled={isPending}
                          className="px-3 py-1.5 bg-ink text-paper text-xs font-medium rounded-lg"
                        >
                          + Add
                        </button>
                      </form>
                    </div>
                    <div className="divide-y divide-rule/70 border-y border-rule text-[13px]">
                      {ws.brand.verifiedStats.map((stat) => (
                        <div
                          key={stat.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <span className="font-mono text-xs font-semibold text-emerald-700">
                            {stat.metric}
                          </span>
                          <span className="text-ink-soft sm:text-right">
                            {stat.context}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="pt-6 border-t border-rule space-y-5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Customer Case Studies (Before → Turning Point → Outcome)
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 text-[13px]">
                      <div className="space-y-2 pb-4 border-b border-rule/70">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-ink">
                            B2B SaaS Seed Founder (DevTools)
                          </span>
                          <span className="font-mono text-xs text-emerald-700">
                            6 inbound demos / 7d
                          </span>
                        </div>
                        <p className="text-ink-soft">
                          <strong className="text-ink">Before:</strong> 14
                          unused ChatGPT drafts; hadn&apos;t posted in 6 weeks.
                        </p>
                        <p className="text-ink-soft">
                          <strong className="text-ink">Turning Point:</strong>{" "}
                          Recorded one 2-minute raw voice rant right after a
                          lost deal call.
                        </p>
                        <p className="text-ink italic">
                          &ldquo;First post I ever published that actually
                          sounded like me — booked 6 real founder demos that
                          week.&rdquo;
                        </p>
                      </div>
                      <div className="space-y-2 pb-4 border-b border-rule/70">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-ink">
                            8-Client Ghostwriting Agency
                          </span>
                          <span className="font-mono text-xs text-emerald-700">
                            6 hrs saved / client
                          </span>
                        </div>
                        <p className="text-ink-soft">
                          <strong className="text-ink">Before:</strong> Chasing
                          CEOs on Slack every Thursday for weekly story
                          approvals.
                        </p>
                        <p className="text-ink-soft">
                          <strong className="text-ink">Turning Point:</strong>{" "}
                          Texted 2-minute no-login phone links every Monday
                          morning.
                        </p>
                        <p className="text-ink italic">
                          &ldquo;CEOs answer on their walk to coffee and never
                          ask for a password reset.&rdquo;
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 flex justify-between">
                    <button
                      type="button"
                      onClick={() => switchPage("icps")}
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      ← 04 · ICPs &amp; Anti-Audience
                    </button>
                    <button
                      type="button"
                      onClick={() => switchPage("competitors")}
                      className="text-xs font-medium text-ink hover:text-cobalt"
                    >
                      Next: 06 · Competitors &amp; Objections →
                    </button>
                  </div>
                </div>
              )}

              {/* PAGE 06: COMPETITIVE BATTLECARDS & OBJECTIONS */}
              {activePage === "competitors" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule">
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                      Page 06 / 07
                    </div>
                    <h2 className="serif-display text-3xl font-medium text-ink mt-1">
                      Competitive Battlecards &amp; Objections
                    </h2>
                    <p className="text-xs text-muted mt-1">
                      How we position cleanly against alternatives — confident
                      and factual, never petty.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Competitor Matrix
                    </div>
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-rule text-muted">
                          <th className="py-2.5 pr-4 font-medium">
                            Alternative
                          </th>
                          <th className="py-2.5 px-4 font-medium">
                            Where It Breaks
                          </th>
                          <th className="py-2.5 pl-4 font-medium text-ink">
                            {ws.brand.brandName} Advantage
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-rule/70 text-[13px]">
                        <tr>
                          <td className="py-3 pr-4 font-semibold text-ink">
                            Raw ChatGPT / Claude
                          </td>
                          <td className="py-3 px-4 text-ink-soft">
                            Blank-doc amnesia, AI clichés, no LinkedIn
                            scheduling, no brand carousels
                          </td>
                          <td className="py-3 pl-4 text-ink">
                            Persistent Dual-DNA + anti-slop enforcement + direct
                            free MCP bridge
                          </td>
                        </tr>
                        <tr>
                          <td className="py-3 pr-4 font-semibold text-ink">
                            Kleo / Taplio
                          </td>
                          <td className="py-3 px-4 text-ink-soft">
                            Text-prompt first; weak brand-locked PDF visuals; no
                            no-login exec links
                          </td>
                          <td className="py-3 pl-4 text-ink">
                            Unlimited voice-first capture + deterministic
                            HTML-to-PDF carousels + Team Posts
                          </td>
                        </tr>
                        <tr>
                          <td className="py-3 pr-4 font-semibold text-ink">
                            HeyBono
                          </td>
                          <td className="py-3 px-4 text-ink-soft">
                            No LinkedIn outlier swipe engine, no 1-link creator
                            style cloner, no MCP
                          </td>
                          <td className="py-3 pl-4 text-ink">
                            Voice capture + LinkedIn Outlier engine + URL style
                            cloning + Free MCP in one workspace
                          </td>
                        </tr>
                        <tr>
                          <td className="py-3 pr-4 font-semibold text-ink">
                            $5K/mo Ghostwriters
                          </td>
                          <td className="py-3 px-4 text-ink-soft">
                            Expensive, slow revision cycles, clients end up
                            sounding like the agency
                          </td>
                          <td className="py-3 pl-4 text-ink">
                            $39/mo self-serve OR empowers agencies to scale 5×
                            faster without losing client voice
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  <div className="pt-6 border-t border-rule space-y-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                      Top Buyer Objections &amp; Approved Rebuttals
                    </div>
                    <div className="divide-y divide-rule/70 border-y border-rule text-[13px]">
                      <div className="py-3">
                        <div className="font-semibold text-ink">
                          &ldquo;Won&apos;t connecting a LinkedIn tool put my
                          account at risk?&rdquo;
                        </div>
                        <div className="text-ink-soft mt-1">
                          Never. Publishing runs strictly through
                          LinkedIn&apos;s official API via bundle.social — zero
                          browser cookie hijacking, zero engagement pods, and
                          zero auto-DM spam.
                        </div>
                      </div>
                      <div className="py-3">
                        <div className="font-semibold text-ink">
                          &ldquo;Will my posts still sound like AI wrote
                          them?&rdquo;
                        </div>
                        <div className="text-ink-soft mt-1">
                          No. Every post starts from your spoken words or lived
                          detail, uses your compiled voice profile, and passes a
                          deterministic 12-rule anti-slop filter (zero em
                          dashes, emojis, or buzzwords).
                        </div>
                      </div>
                      <div className="py-3">
                        <div className="font-semibold text-ink">
                          &ldquo;I don&apos;t have time to log into another tool
                          every day.&rdquo;
                        </div>
                        <div className="text-ink-soft mt-1">
                          Record one 2-minute phone voice note once a week — or
                          manage your drafts directly inside ChatGPT / Claude
                          via our free MCP server.
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 flex justify-between">
                    <button
                      type="button"
                      onClick={() => switchPage("proof")}
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      ← 05 · Proof &amp; Case Studies
                    </button>
                    <button
                      type="button"
                      onClick={() => switchPage("lexicon")}
                      className="text-xs font-medium text-ink hover:text-cobalt"
                    >
                      Next: 07 · Voice, Lexicon &amp; Docs →
                    </button>
                  </div>
                </div>
              )}

              {/* PAGE 07: BRAND VOICE, LEXICON, COMPLIANCE & RAW DOCS */}
              {activePage === "lexicon" && (
                <div className="space-y-8">
                  <div className="pb-5 border-b border-rule">
                    <div className="text-[11px] font-mono uppercase tracking-[0.14em] text-cobalt">
                      Page 07 / 07
                    </div>
                    <h2 className="serif-display text-3xl font-medium text-ink mt-1">
                      Brand Voice, Lexicon &amp; Knowledge Docs
                    </h2>
                    <p className="text-xs text-muted mt-1">
                      Exact vocabulary rules, compliance boundaries, and raw
                      Brand Markdown documents injected into the AI.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-3.5">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Brand Tone Calibration
                      </div>
                      <div className="space-y-3 text-xs">
                        <div>
                          <div className="flex justify-between text-ink-soft mb-1">
                            <span>Formal / Academic</span>
                            <span className="font-medium text-ink">
                              Conversational Operator
                            </span>
                          </div>
                          <div className="h-1.5 bg-surface rounded-full overflow-hidden">
                            <div className="h-full bg-ink w-[82%]" />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between text-ink-soft mb-1">
                            <span>Hype / Buzzwordy</span>
                            <span className="font-medium text-ink">
                              Evidence &amp; Metric-Led
                            </span>
                          </div>
                          <div className="h-1.5 bg-surface rounded-full overflow-hidden">
                            <div className="h-full bg-ink w-[90%]" />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between text-ink-soft mb-1">
                            <span>Safe Consensus</span>
                            <span className="font-medium text-ink">
                              Grounded Contrarian
                            </span>
                          </div>
                          <div className="h-1.5 bg-surface rounded-full overflow-hidden">
                            <div className="h-full bg-ink w-[72%]" />
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Compliance &amp; Claim Boundaries
                      </div>
                      <ul className="space-y-2 text-[13px] text-ink-soft">
                        <li>
                          <strong className="text-ink">
                            Locked launch facts:
                          </strong>{" "}
                          {cleanDomain} · Official bundle.social API · Free MCP
                          on $0 plan.
                        </li>
                        <li>
                          <strong className="text-red-800">Never claim:</strong>{" "}
                          Guaranteed viral reach, follower counts, or automated
                          LinkedIn growth hacks.
                        </li>
                        <li>
                          <strong className="text-red-800">
                            Never invent:
                          </strong>{" "}
                          Unverified customer names, revenue metrics, or
                          unshipped integrations.
                        </li>
                      </ul>
                    </div>
                  </div>

                  <div className="pt-6 border-t border-rule grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800">
                        Words &amp; Concepts We Own
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          "Dual-DNA",
                          "Capture Problem",
                          "Anti-Slop",
                          "Planned vs. Scheduled",
                          "No-Login Voice Links",
                          "Outlier Score",
                        ].map((term) => (
                          <span
                            key={term}
                            className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs"
                          >
                            {term}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-red-800">
                        Strictly Banned Brand Words
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {[
                          "Delve",
                          "Game-changer",
                          "Unlock potential",
                          "Thrilled to announce",
                          "Em dashes (—)",
                          "Keyword #hashtags",
                        ].map((term) => (
                          <span
                            key={term}
                            className="px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-800 text-xs"
                          >
                            {term}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Editable Raw Brand Markdown Knowledge Files */}
                  <div className="pt-6 border-t border-rule space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                        Raw Company Brand Knowledge Docs (.md)
                      </div>
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={handleSaveDoc}
                        className="px-3 py-1 bg-ink hover:bg-cobalt text-paper text-xs font-medium rounded-lg transition-colors"
                      >
                        Save doc
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {Object.keys(ws.brand.brandDocs).map((key) => {
                        const active = key === activeDocKey;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => handleSelectDoc(key)}
                            className={`px-3 py-1.5 rounded-lg font-mono text-xs border transition-colors ${
                              active
                                ? "bg-ink text-paper border-ink"
                                : "bg-white text-ink-soft border-rule hover:border-ink"
                            }`}
                          >
                            {key}
                          </button>
                        );
                      })}
                    </div>
                    <textarea
                      rows={8}
                      value={docContent}
                      onChange={(e) => setDocContent(e.target.value)}
                      className="clean-input w-full rounded-xl p-4 font-mono text-xs leading-relaxed text-ink resize-none"
                    />
                  </div>

                  <div className="pt-4 flex justify-start">
                    <button
                      type="button"
                      onClick={() => switchPage("competitors")}
                      className="text-xs font-medium text-muted hover:text-ink"
                    >
                      ← 06 · Competitors &amp; Objections
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* STATE B: No Company Brand (Personal-Only User Empty State!) */
        <div className="flex-1 overflow-y-auto p-6">
          <div className="max-w-xl mx-auto mt-10 bg-white border border-rule rounded-2xl p-7 text-center space-y-4">
            <div className="w-11 h-11 rounded-xl bg-surface border border-rule text-ink mx-auto flex items-center justify-center font-semibold text-sm">
              ME
            </div>
            <div>
              <h2 className="text-base font-semibold text-ink">
                No company brand connected
              </h2>
              <p className="text-xs text-ink-soft mt-1 leading-relaxed">
                You&apos;re in pure personal mode — everything runs off{" "}
                <strong>My Brain</strong>. Only scan a website below if you
                later want to build a 7-page Company Brand DNA.
              </p>
            </div>
            <form
              onSubmit={handleConnectFromEmpty}
              className="flex flex-col sm:flex-row gap-2 pt-1"
            >
              <input
                type="url"
                value={emptyStateUrl}
                onChange={(e) => setEmptyStateUrl(e.target.value)}
                placeholder="https://yourcompany.com"
                className="clean-input flex-1 rounded-lg px-3 py-2 text-xs text-ink"
              />
              <button
                type="submit"
                disabled={isPending}
                className="px-4 py-2 bg-ink hover:bg-cobalt text-paper text-xs font-medium rounded-lg transition-colors shrink-0"
              >
                Scan Website
              </button>
            </form>
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="fixed bottom-5 right-6 z-50 bg-ink text-paper text-xs px-4 py-2.5 rounded-lg shadow-lg">
          {toastMsg}
        </div>
      )}
    </section>
  );
}
