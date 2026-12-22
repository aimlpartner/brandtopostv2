"use client";

import { getTimezoneOption } from "@brandtopost/config";
import type { WorkspacePostRecord } from "@brandtopost/db";
import {
  autoCleanCaptionText,
  computeLinkedInMobileFold,
  inspectAndCleanCaption,
} from "@brandtopost/lint";
import { useEffect, useState } from "react";
import {
  LinkedInPostCard,
  deriveLinkedInInitials,
  type LinkedInPostAuthor,
} from "../../_components/linkedin";
import { CircularProgressSpinner } from "../../_components/progress-spinner";
import {
  DatePickerField,
  addDaysToIso,
  getLocalTodayIso,
} from "./date-picker-field";
import { TimePickerField } from "./time-picker-field";

function usePendingActionPercent(active: boolean) {
  const [percent, setPercent] = useState(0);
  useEffect(() => {
    if (!active) {
      setPercent(0);
      return;
    }
    setPercent(12);
    const id = window.setInterval(() => {
      setPercent((prev) => Math.min(92, prev + Math.max(1, (92 - prev) * 0.16)));
    }, 140);
    return () => window.clearInterval(id);
  }, [active]);
  return percent;
}

export interface PostEditorModalProps {
  post: WorkspacePostRecord | null;
  author?: LinkedInPostAuthor;
  extraBannedPhrases: string[];
  isPending: boolean;
  onClose: () => void;
  onAutoCleaned?: () => void;
  onSave: (input: {
    postId: string;
    expectedVersion: number;
    bodyText: string;
    firstCommentText: string;
    nextStatus?: "draft" | "planned";
  }) => void;
}

export function PostEditorModal({
  post,
  author,
  extraBannedPhrases,
  isPending,
  onClose,
  onAutoCleaned,
  onSave,
}: PostEditorModalProps) {
  const [bodyText, setBodyText] = useState("");
  const [firstCommentText, setFirstCommentText] = useState("");
  const [editorTab, setEditorTab] = useState<"write" | "preview">("write");
  const [activeBtn, setActiveBtn] = useState<"save" | "planned" | null>(null);
  const editorPercent = usePendingActionPercent(isPending && activeBtn !== null);

  useEffect(() => {
    if (post) {
      setBodyText(post.bodyText);
      setFirstCommentText(post.firstCommentText);
      setEditorTab("write");
      setActiveBtn(null);
    }
  }, [post]);

  useEffect(() => {
    if (!isPending) setActiveBtn(null);
  }, [isPending]);

  if (!post) {
    return null;
  }

  const inspection = inspectAndCleanCaption(bodyText, {
    extraBannedPhrases,
    stripUrlsFromBody: false,
    autoSplitDenseParagraphs: false,
  });

  const hasMedia =
    post.visualFormat !== "none" &&
    post.visualStatus !== "none" &&
    post.visualStatus !== "degraded_text_only";
  const fold = computeLinkedInMobileFold(bodyText, hasMedia);
  const firstLineChars = (bodyText.split("\n")[0] ?? "").trim().length;

  return (
    <div className="fixed inset-0 z-50 bg-ink/40 flex items-center justify-center p-4 sm:p-6">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Edit Post"
        className="bg-paper border border-rule rounded-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden shadow-xl"
      >
        <div className="h-14 px-5 border-b border-rule bg-paper flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="font-display text-sm font-semibold text-ink">
              Edit Post
            </span>
            <div className="inline-flex items-center bg-surface p-0.5 rounded-lg border border-rule/80">
              <button
                type="button"
                onClick={() => setEditorTab("write")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  editorTab === "write"
                    ? "bg-cobalt text-white"
                    : "text-ink-soft hover:text-ink"
                }`}
              >
                Write
              </button>
              <button
                type="button"
                onClick={() => setEditorTab("preview")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  editorTab === "preview"
                    ? "bg-cobalt text-white"
                    : "text-ink-soft hover:text-ink"
                }`}
              >
                LinkedIn Preview
              </button>
            </div>
            {inspection.antiSlopClean ? (
              <div className="px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-medium">
                Anti-Slop: Clean
              </div>
            ) : (
              <div className="px-2.5 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-medium">
                Anti-Slop: {inspection.issues.length} fix
                {inspection.issues.length > 1 ? "es" : ""}
              </div>
            )}
            <span
              className={`font-mono text-[11px] ${
                firstLineChars <= 210 ? "text-muted" : "text-amber-700"
              }`}
              title="LinkedIn 210ch mobile fold check"
            >
              Fold: {firstLineChars}/210ch ·{" "}
              {fold.needsFold ? "…more active" : "fits above fold"}
            </span>
            <span className="font-mono text-[11px] text-muted">
              {bodyText.length.toLocaleString()} / 3,000
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-2 py-1 text-muted hover:text-ink text-sm"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {editorTab === "preview" ? (
            <div className="max-w-[520px] mx-auto py-1">
              <LinkedInPostCard
                author={
                  author ?? {
                    name: "Your LinkedIn Profile",
                    headline: "Founder · BrandToPost",
                    initials: deriveLinkedInInitials("Your LinkedIn Profile"),
                    connectionDegree: "1st",
                    timestampLabel: "Just now",
                  }
                }
                bodyText={bodyText}
                hasMedia={hasMedia}
                firstCommentText={firstCommentText.trim() || null}
                engagement={{
                  mode: "preview",
                  rightLabel: "Live draft preview",
                }}
              />
            </div>
          ) : (
            <>
              <textarea
                rows={9}
                maxLength={3000}
                value={bodyText}
                onChange={(e) => setBodyText(e.target.value)}
                className="clean-input w-full rounded-xl p-4 text-[14px] leading-[1.6] text-ink resize-none"
              />

              {!inspection.antiSlopClean && (
                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1.5">
                  <div className="font-semibold">
                    Detected LinkedIn reach killers:
                  </div>
                  <ul className="list-disc list-inside space-y-0.5 text-[11.5px]">
                    {inspection.issues.slice(0, 4).map((iss, idx) => (
                      <li key={idx}>{iss}</li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => {
                      const cleaned = autoCleanCaptionText(
                        bodyText,
                        extraBannedPhrases
                      );
                      setBodyText(cleaned.cleanedText);
                      const firstUrl = cleaned.extractedUrls[0];
                      if (firstUrl && !firstCommentText.trim()) {
                        setFirstCommentText(
                          `Full link & details here: ${firstUrl}`
                        );
                      }
                      onAutoCleaned?.();
                    }}
                    className="mt-1.5 underline font-semibold text-amber-950"
                  >
                    Auto-clean now
                  </button>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-medium text-ink-soft mb-1">
                  Auto First Comment (optional — posted +1 min via bundle.social)
                </label>
                <input
                  type="text"
                  value={firstCommentText}
                  onChange={(e) => setFirstCommentText(e.target.value)}
                  placeholder="Drop your link or lead magnet here..."
                  className="clean-input w-full rounded-lg px-3 py-2 text-xs text-ink"
                />
              </div>
            </>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-rule bg-paper flex items-center justify-between gap-2 shrink-0">
          {post.status === "draft" || post.status === "planned" ? (
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                setActiveBtn("planned");
                onSave({
                  postId: post.id,
                  expectedVersion: post.version,
                  bodyText,
                  firstCommentText,
                  nextStatus: "planned",
                });
              }}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-rule bg-white hover:border-ink text-ink disabled:opacity-70 inline-flex items-center gap-1.5"
            >
              {isPending && activeBtn === "planned" ? (
                <>
                  <CircularProgressSpinner
                    percent={editorPercent}
                    size="xs"
                    tone="dark"
                  />
                  <span>Saving…</span>
                </>
              ) : (
                "Save as Planned"
              )}
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium rounded-lg text-ink-soft hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isPending || bodyText.trim().length < 5}
              onClick={() => {
                setActiveBtn("save");
                onSave({
                  postId: post.id,
                  expectedVersion: post.version,
                  bodyText,
                  firstCommentText,
                });
              }}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-cobalt hover:bg-cobalt-hover text-white disabled:opacity-50 inline-flex items-center gap-1.5"
            >
              {isPending && activeBtn === "save" ? (
                <>
                  <CircularProgressSpinner
                    percent={editorPercent}
                    size="xs"
                    tone="light"
                  />
                  <span>Saving…</span>
                </>
              ) : (
                "Save Changes"
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export interface SchedulePostModalProps {
  post: WorkspacePostRecord | null;
  timezone: string;
  isPending: boolean;
  onClose: () => void;
  onConfirmSchedule: (input: {
    postId: string;
    expectedVersion: number;
    scheduledDate: string;
    scheduledTime: string;
    autoFirstComment: boolean;
  }) => void;
  onPublishNow: (input: {
    postId: string;
    expectedVersion: number;
    autoFirstComment: boolean;
  }) => void;
}

export function SchedulePostModal({
  post,
  timezone,
  isPending,
  onClose,
  onConfirmSchedule,
  onPublishNow,
}: SchedulePostModalProps) {
  const todayIso = getLocalTodayIso();
  const [schedDate, setSchedDate] = useState(() => addDaysToIso(todayIso, 1));
  const [schedTime, setSchedTime] = useState("09:30");
  const [autoFirstComment, setAutoFirstComment] = useState(true);
  const [activeBtn, setActiveBtn] = useState<"publish" | "schedule" | null>(null);
  const schedPercent = usePendingActionPercent(isPending && activeBtn !== null);

  useEffect(() => {
    if (!isPending) setActiveBtn(null);
  }, [isPending]);

  useEffect(() => {
    if (post) {
      const currentTodayIso = getLocalTodayIso();
      const candidateIso =
        post.calendarDateIso ??
        (post.scheduledForIso ? post.scheduledForIso.slice(0, 10) : null);
      if (candidateIso && candidateIso >= currentTodayIso) {
        setSchedDate(candidateIso);
      } else if (candidateIso) {
        setSchedDate(currentTodayIso);
      } else {
        setSchedDate(addDaysToIso(currentTodayIso, 1));
      }

      if (typeof post.calendarHour === "number") {
        setSchedTime(`${String(post.calendarHour).padStart(2, "0")}:30`);
      } else {
        setSchedTime("09:30");
      }

      setAutoFirstComment(
        post.autoFirstComment || Boolean(post.firstCommentText)
      );
    }
  }, [post]);

  if (!post) {
    return null;
  }

  const tzOpt = getTimezoneOption(timezone);

  return (
    <div className="fixed inset-0 z-50 bg-ink/30 flex items-center justify-center p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Schedule to LinkedIn"
        className="bg-white border border-rule rounded-xl max-w-[480px] w-full p-5 space-y-4 shadow-lg"
      >
        <div className="flex items-center justify-between pb-3 border-b border-rule">
          <div>
            <div className="font-display text-sm font-semibold text-ink">
              Schedule to LinkedIn
            </div>
            <div className="text-[11px] text-muted mt-0.5">
              Personal profile · Exact-minute publish via bundle.social
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-muted hover:text-ink text-sm"
          >
            ✕
          </button>
        </div>

        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-ink-soft mb-1">
                Date
              </label>
              <DatePickerField
                label="Publish date"
                value={schedDate}
                onChange={setSchedDate}
                minDateIso={todayIso}
                constraintHint="Past dates cannot be scheduled"
                className="w-full"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-ink-soft mb-1">
                Time ({tzOpt.shortLabel})
              </label>
              <TimePickerField
                label="Publish time"
                value={schedTime}
                onChange={setSchedTime}
                timezoneLabel={tzOpt.shortLabel}
                className="w-full"
                presets={[
                  { label: "08:30 AM", time24: "08:30" },
                  { label: "09:30 AM", time24: "09:30" },
                  { label: "12:30 PM", time24: "12:30" },
                  { label: "05:00 PM", time24: "17:00" },
                ]}
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 p-3 rounded-lg bg-paper border border-rule cursor-pointer">
            <input
              type="checkbox"
              checked={autoFirstComment}
              onChange={(e) => setAutoFirstComment(e.target.checked)}
              className="mt-0.5 accent-ink"
            />
            <div>
              <div className="font-medium text-ink">
                Auto-post first comment (+1 min)
              </div>
              <div className="text-[11px] text-muted mt-0.5">
                Drops your link or CTA in the first comment via bundle.social
                once live so LinkedIn never throttles reach.
              </div>
            </div>
          </label>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-rule">
          {post.status !== "published" ? (
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                setActiveBtn("publish");
                onPublishNow({
                  postId: post.id,
                  expectedVersion: post.version,
                  autoFirstComment,
                });
              }}
              className="px-3 py-2 text-xs font-medium rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-900 transition-colors disabled:opacity-70 inline-flex items-center gap-1.5"
            >
              {isPending && activeBtn === "publish" ? (
                <>
                  <CircularProgressSpinner
                    percent={schedPercent}
                    size="xs"
                    tone="dark"
                  />
                  <span>Publishing…</span>
                </>
              ) : (
                "Publish Now"
              )}
            </button>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium rounded-lg border border-rule text-ink-soft hover:text-ink"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                setActiveBtn("schedule");
                onConfirmSchedule({
                  postId: post.id,
                  expectedVersion: post.version,
                  scheduledDate: schedDate,
                  scheduledTime: schedTime,
                  autoFirstComment,
                });
              }}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-cobalt hover:bg-cobalt-hover text-white transition-colors disabled:opacity-70 inline-flex items-center gap-1.5"
            >
              {isPending && activeBtn === "schedule" ? (
                <>
                  <CircularProgressSpinner
                    percent={schedPercent}
                    size="xs"
                    tone="light"
                  />
                  <span>Scheduling…</span>
                </>
              ) : (
                "Confirm Schedule"
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
