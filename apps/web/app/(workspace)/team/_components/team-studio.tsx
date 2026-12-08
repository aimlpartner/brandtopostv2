"use client";

import type { VoiceAndTeamWorkspaceState } from "@brandtopost/db";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import {
  generateTeamDraftsAction,
  rewriteTeamDraftAction,
  sendTeammateLinkAction,
  toggleTeammateSelectionAction,
  updateTeamDraftBodyAction,
  upsertTeammateProfileAction,
} from "../actions";

const TEAM_PROMPT_EXAMPLES: Record<"launch" | "hiring" | "milestone", string> =
  {
    launch:
      "We just launched our latest product update after listening to customer feedback over the last 6 weeks.",
    hiring:
      "We are hiring a founding product engineer (remote) who cares deeply about clean UX, fast shipping, and talking directly to users.",
    milestone:
      "A customer shared how switching their workflow saved their team hours every week—here is what actually drove the result.",
  };

export function TeamStudio({
  initialAppUrl,
  initialVoiceTeam,
}: {
  initialAppUrl: string;
  initialVoiceTeam: VoiceAndTeamWorkspaceState;
}) {
  const [appUrl, setAppUrl] = useState<string>(initialAppUrl);
  const [voiceTeam, setVoiceTeam] =
    useState<VoiceAndTeamWorkspaceState>(initialVoiceTeam);
  const [masterUpdate, setMasterUpdate] = useState<string>(
    initialVoiceTeam.activeCampaign.masterUpdate
  );
  const [draftEdits, setDraftEdits] = useState<Record<string, string>>({});

  // + Add teammate popover
  const [addOpen, setAddOpen] = useState<boolean>(false);
  const [newName, setNewName] = useState<string>("");
  const [newRole, setNewRole] = useState<string>("");
  const [newEmail, setNewEmail] = useState<string>("");
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const [isPending, startTransition] = useTransition();
  const [toast, setToast] = useState<string | null>(null);

  function showToast(msg: string) {
    setToast(msg);
  }

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (!addOpen) return;
    function onDocPointerDown(e: PointerEvent) {
      if (
        popoverRef.current &&
        e.target instanceof Node &&
        !popoverRef.current.contains(e.target)
      ) {
        setAddOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setAddOpen(false);
      }
    }
    document.addEventListener("pointerdown", onDocPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onDocPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [addOpen]);

  const selectedMembers = voiceTeam.teamMembers.filter((m) => m.selected);

  async function copyToClipboard(text: string, message: string) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(message);
    } catch {
      showToast(message);
    }
  }

  function handleLoadExample(key: "launch" | "hiring" | "milestone") {
    const example = TEAM_PROMPT_EXAMPLES[key];
    setMasterUpdate(example);
    startTransition(async () => {
      const snap = await generateTeamDraftsAction({
        masterUpdate: example,
        memberIds: selectedMembers.map((m) => m.id),
      });
      setAppUrl(snap.appUrl);
      setVoiceTeam(snap.voiceTeam);
      setDraftEdits({});
      showToast(
        `Wrote ${snap.voiceTeam.activeCampaign.drafts.length} unique LinkedIn posts`
      );
    });
  }

  function handleGenerateTeamPosts() {
    if (masterUpdate.trim().length < 5) {
      showToast("Write a short 1–2 sentence company update first");
      return;
    }
    if (selectedMembers.length === 0) {
      showToast("Select at least one teammate above");
      return;
    }
    startTransition(async () => {
      const snap = await generateTeamDraftsAction({
        masterUpdate: masterUpdate.trim(),
        memberIds: selectedMembers.map((m) => m.id),
      });
      setAppUrl(snap.appUrl);
      setVoiceTeam(snap.voiceTeam);
      setDraftEdits({});
      showToast(
        `Wrote ${snap.voiceTeam.activeCampaign.drafts.length} unique LinkedIn posts — ready to review & send`
      );
    });
  }

  function handleToggleMember(memberId: string) {
    startTransition(async () => {
      const snap = await toggleTeammateSelectionAction({ memberId });
      setAppUrl(snap.appUrl);
      setVoiceTeam(snap.voiceTeam);
    });
  }

  function handleAddTeammate(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim() || !newRole.trim()) return;
    const addedName = newName.trim();
    startTransition(async () => {
      const snap = await upsertTeammateProfileAction({
        fullName: addedName,
        roleTitle: newRole.trim(),
        email: newEmail.trim() || undefined,
      });
      setAppUrl(snap.appUrl);
      setVoiceTeam(snap.voiceTeam);
      setNewName("");
      setNewRole("");
      setNewEmail("");
      setAddOpen(false);
      showToast(`Added ${addedName} and drafted their LinkedIn post`);
    });
  }

  function handleRewriteSingle(memberId: string, firstName: string) {
    startTransition(async () => {
      const snap = await rewriteTeamDraftAction({
        teamMemberId: memberId,
        masterUpdate,
      });
      setAppUrl(snap.appUrl);
      setVoiceTeam(snap.voiceTeam);
      const updated = snap.voiceTeam.activeCampaign.drafts.find(
        (d) => d.teamMemberId === memberId
      );
      if (updated) {
        setDraftEdits((prev) => {
          const copy = { ...prev };
          delete copy[updated.id];
          return copy;
        });
      }
      showToast(`Rewrote ${firstName}'s post with a fresh angle`);
    });
  }

  function handleBlurSaveDraft(draftId: string, currentText: string) {
    const edited = draftEdits[draftId];
    if (edited === undefined || edited === currentText) return;
    startTransition(async () => {
      const snap = await updateTeamDraftBodyAction({
        draftId,
        bodyText: edited,
      });
      setAppUrl(snap.appUrl);
      setVoiceTeam(snap.voiceTeam);
    });
  }

  function handleSendToTeammate(memberId: string, firstName: string) {
    startTransition(async () => {
      const res = await sendTeammateLinkAction({ teamMemberId: memberId });
      setAppUrl(res.snapshot.appUrl);
      setVoiceTeam(res.snapshot.voiceTeam);
      await copyToClipboard(
        res.shareUrl,
        `Sent to ${firstName} & copied their 1-click magic link!`
      );
    });
  }

  const campaignPackUrl = `${appUrl}/r/${voiceTeam.activeCampaign.campaignShareToken}`;

  return (
    <section className="flex flex-col h-full overflow-hidden bg-paper">
      {/* Header */}
      <header className="h-14 px-7 border-b border-rule bg-paper flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="text-[15px] font-semibold text-ink shrink-0">
            Team Posts
          </h1>
          <span className="hidden sm:inline text-xs text-muted truncate">
            Write 1 company update → get a unique LinkedIn post for each
            teammate in their own voice
          </span>
        </div>

        {/* + Add Teammate Popover */}
        <div ref={popoverRef} className="relative shrink-0">
          <button
            type="button"
            onClick={() => setAddOpen((o) => !o)}
            className="px-3 py-1.5 bg-white border border-rule hover:border-ink text-xs font-medium rounded-lg text-ink transition-colors cursor-pointer"
          >
            + Add teammate
          </button>

          {addOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-68 bg-white border border-rule rounded-xl shadow-lg p-3.5 space-y-2.5 z-40">
              <div className="text-xs font-semibold text-ink">
                Add a teammate
              </div>
              <form onSubmit={handleAddTeammate} className="space-y-2">
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Full name (e.g., Priya Shah)"
                  className="clean-input w-full rounded-lg px-2.5 py-1.5 text-xs text-ink"
                />
                <input
                  type="text"
                  required
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  placeholder="Role (e.g., Head of Sales)"
                  className="clean-input w-full rounded-lg px-2.5 py-1.5 text-xs text-ink"
                />
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="Email (optional, for magic link)"
                  className="clean-input w-full rounded-lg px-2.5 py-1.5 text-xs text-ink"
                />
                <button
                  type="submit"
                  disabled={isPending}
                  className="w-full py-1.5 bg-ink hover:bg-cobalt text-paper text-xs font-medium rounded-lg cursor-pointer"
                >
                  Add to team
                </button>
              </form>
            </div>
          )}
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-7 py-6 bg-paper">
        <div className="max-w-[1440px] mx-auto space-y-8">
          {/* STEP 1: WRITE 1 UPDATE & PICK TEAMMATES */}
          <div className="pb-7 border-b border-rule space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-ink">
                1. What do you want your team to post about?
              </div>
              <div className="flex items-center gap-3 text-[11px] text-muted">
                <span>Examples:</span>
                <button
                  type="button"
                  onClick={() => handleLoadExample("launch")}
                  className="text-ink-soft hover:text-ink underline underline-offset-2 cursor-pointer"
                >
                  Product launch
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadExample("hiring")}
                  className="text-ink-soft hover:text-ink underline underline-offset-2 cursor-pointer"
                >
                  We’re hiring
                </button>
                <button
                  type="button"
                  onClick={() => handleLoadExample("milestone")}
                  className="text-ink-soft hover:text-ink underline underline-offset-2 cursor-pointer"
                >
                  Customer win
                </button>
              </div>
            </div>

            <textarea
              rows={2}
              value={masterUpdate}
              onChange={(e) => setMasterUpdate(e.target.value)}
              placeholder="Write the news in 1–2 plain sentences (launch, milestone, hiring, or event)…"
              className="clean-input w-full rounded-lg px-4 py-3 text-[13.5px] leading-relaxed text-ink bg-white resize-none"
            />

            <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted mr-1">
                  Who should post:
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {voiceTeam.teamMembers.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => handleToggleMember(m.id)}
                      className={`px-2.5 py-1 rounded-full text-xs flex items-center gap-1.5 border transition-colors cursor-pointer ${
                        m.selected
                          ? "bg-ink text-paper border-ink font-medium"
                          : "bg-white text-ink-soft border-rule hover:border-ink"
                      }`}
                    >
                      {m.avatarUrl ? (
                        <img
                          src={m.avatarUrl}
                          alt={m.fullName}
                          className="w-5 h-5 rounded-full object-cover shrink-0"
                        />
                      ) : (
                        <span
                          className="w-5 h-5 rounded-full text-white text-[9px] font-semibold flex items-center justify-center shrink-0"
                          style={{ backgroundColor: m.avatarBg }}
                        >
                          {m.initials}
                        </span>
                      )}
                      <span>{m.firstName}</span>
                      <span className="opacity-70 text-[10px]">
                        · {m.roleTitle}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={isPending}
                onClick={handleGenerateTeamPosts}
                className="px-5 py-2 bg-ink hover:bg-cobalt text-paper text-xs font-semibold rounded-lg transition-colors shrink-0 cursor-pointer disabled:opacity-60"
              >
                {isPending
                  ? "Writing drafts…"
                  : `Write ${selectedMembers.length} unique ${
                      selectedMembers.length === 1 ? "post" : "posts"
                    } →`}
              </button>
            </div>
          </div>

          {/* STEP 2: REVIEW & SEND EACH TEAMMATE THEIR POST */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-ink">
                  2. Review &amp; send each teammate their post
                </div>
                <div className="text-[11px] text-muted mt-0.5">
                  Click any post to edit directly — each person gets a distinct
                  angle and anti-pod stagger timing so your team never looks
                  copy-pasted.
                </div>
              </div>

              {voiceTeam.activeCampaign.campaignShareToken ? (
                <div className="flex items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      void copyToClipboard(
                        campaignPackUrl,
                        "Copied no-login approval link for all teammates!"
                      )
                    }
                    className="text-xs font-medium text-cobalt hover:underline cursor-pointer"
                  >
                    Copy approval link for everyone (no login)
                  </button>
                  <Link
                    href={`/r/${voiceTeam.activeCampaign.campaignShareToken}`}
                    target="_blank"
                    className="text-xs text-ink-soft hover:text-ink underline"
                  >
                    Open pack ↗
                  </Link>
                </div>
              ) : null}
            </div>

            {selectedMembers.length === 0 ? (
              <div className="py-12 text-center text-xs text-muted">
                Select at least one teammate above to generate their LinkedIn
                post.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-7 items-start">
                {selectedMembers.map((member, idx) => {
                  const draft = voiceTeam.activeCampaign.drafts.find(
                    (d) => d.teamMemberId === member.id
                  );
                  const bodyVal = draft
                    ? (draftEdits[draft.id] ?? draft.bodyText)
                    : "";
                  const staggerMins = draft?.staggerMinutes ?? idx * 25;
                  const statusLabel =
                    draft?.status === "sent"
                      ? "Sent ✓"
                      : draft?.status === "copied"
                        ? "Copied ✓"
                        : draft?.status === "scheduled"
                          ? "Planned ✓"
                          : "Draft";

                  return (
                    <div
                      key={member.id}
                      className="pt-4 border-t border-rule flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {member.avatarUrl ? (
                              <img
                                src={member.avatarUrl}
                                alt={member.fullName}
                                className="w-9 h-9 rounded-full object-cover shrink-0 border border-rule"
                              />
                            ) : (
                              <span
                                className="w-9 h-9 rounded-full text-white text-xs font-semibold flex items-center justify-center shrink-0"
                                style={{ backgroundColor: member.avatarBg }}
                              >
                                {member.initials}
                              </span>
                            )}
                            <div className="min-w-0">
                              <div className="text-[13.5px] font-semibold text-ink truncate">
                                {member.fullName}
                              </div>
                              <div className="text-[11px] text-muted truncate">
                                {member.roleTitle} · {member.angleLabel}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-[10px] text-muted bg-surface px-1.5 py-0.5 rounded">
                              +{staggerMins}m
                            </span>
                            <span
                              className={`text-[11px] font-medium ${
                                draft?.status === "sent" ||
                                draft?.status === "copied" ||
                                draft?.status === "scheduled"
                                  ? "text-emerald-700"
                                  : "text-muted"
                              }`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                        </div>

                        {draft ? (
                          <textarea
                            rows={7}
                            value={bodyVal}
                            onChange={(e) =>
                              setDraftEdits((prev) => ({
                                ...prev,
                                [draft.id]: e.target.value,
                              }))
                            }
                            onBlur={() =>
                              handleBlurSaveDraft(draft.id, draft.bodyText)
                            }
                            className="w-full text-[13.5px] text-ink leading-[1.55] focus:outline-none bg-white/80 border border-rule/80 focus:border-ink rounded-xl p-4 min-h-[175px] resize-y"
                          />
                        ) : (
                          <div className="bg-white/60 border border-rule/80 rounded-xl p-4 min-h-[175px] flex items-center justify-center text-xs text-muted">
                            Click &quot;Write unique posts →&quot; above to
                            generate {member.firstName}&apos;s draft.
                          </div>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                        <div className="flex items-center gap-3 text-ink-soft">
                          <button
                            type="button"
                            onClick={() =>
                              void copyToClipboard(
                                bodyVal,
                                `Copied ${member.firstName}'s post!`
                              )
                            }
                            className="hover:text-ink font-medium cursor-pointer"
                          >
                            Copy
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() =>
                              handleRewriteSingle(member.id, member.firstName)
                            }
                            className="hover:text-ink font-medium cursor-pointer"
                          >
                            Rewrite
                          </button>
                          {draft && (
                            <Link
                              href={`/r/${draft.shareToken}`}
                              target="_blank"
                              className="hover:text-ink font-medium"
                            >
                              Preview ↗
                            </Link>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={isPending || !draft}
                          onClick={() =>
                            handleSendToTeammate(member.id, member.firstName)
                          }
                          className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer disabled:opacity-60 ${
                            draft?.status === "sent"
                              ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "bg-ink hover:bg-cobalt text-paper"
                          }`}
                        >
                          {draft?.status === "sent"
                            ? "Copy link again"
                            : `Send to ${member.firstName}`}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 bg-ink text-paper px-4 py-2.5 rounded-xl shadow-lg text-xs font-medium">
          {toast}
        </div>
      )}
    </section>
  );
}
