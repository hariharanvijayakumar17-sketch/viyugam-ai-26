import React from "react";

/* Atoms from the beautifului.dev RecommendationCard: the three-bar
 * signal meter, inline entity chip and value pill. */

export const SignalMeter: React.FC<{ signal: number; tone: string; label?: string }> = ({ signal, tone, label }) => (
  <span className="flex items-end gap-0.5" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {[0, 1, 2].map((bar) => (
      <span
        key={bar}
        className="w-1 rounded-full transition-colors duration-300"
        style={{ height: 10, background: bar < signal ? tone : "var(--line-strong)" }}
      />
    ))}
  </span>
);

export const EntityChip: React.FC<{ name: React.ReactNode; dot?: string; mono?: boolean }> = ({ name, dot = "bg-accent", mono }) => (
  <span className={`inline-flex items-center gap-1 align-baseline font-medium text-ink ${mono ? "mono" : ""}`}>
    <span className={`inline-block size-2 rounded-full ${dot}`} aria-hidden="true" />
    {name}
  </span>
);

export const ValuePill: React.FC<{ children: React.ReactNode; tone?: "green" | "orange" | "red" | "neutral" }> = ({
  children,
  tone = "neutral",
}) => (
  <span
    className={`mono inline-flex h-5 items-center rounded-full px-1.5 align-baseline text-[11.5px] font-medium ${
      tone === "green"
        ? "bg-green-tint text-green"
        : tone === "orange"
        ? "bg-orange-tint text-orange"
        : tone === "red"
        ? "bg-red-tint text-red"
        : "bg-field text-ink shadow-hairline"
    }`}
  >
    {children}
  </span>
);

/** Green "sent" confirmation pill (ApprovalCard / DiffTable). */
export const SentPill: React.FC<{ children: React.ReactNode; tone?: "green" | "orange" | "red" }> = ({ children, tone = "green" }) => {
  const cls =
    tone === "red" ? "bg-red-tint text-red" : tone === "orange" ? "bg-orange-tint text-orange" : "bg-green-tint text-green";
  const dot = tone === "red" ? "bg-red" : tone === "orange" ? "bg-orange" : "bg-green";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full py-1 pl-1 pr-2.5 text-[12.5px] font-medium ${cls}`}
      style={{ animation: "pop-in 260ms cubic-bezier(0.23,1,0.32,1) both" }}
    >
      <span className={`flex size-4.5 items-center justify-center rounded-full text-white ${dot}`}>
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M20 6L9 17l-5-5" />
        </svg>
      </span>
      {children}
    </span>
  );
};
