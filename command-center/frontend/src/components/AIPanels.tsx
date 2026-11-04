import { Brain, FlaskConical, Lightbulb, ShieldQuestion, Target } from 'lucide-react';
import type { FailureAnalysis, GroundingReport } from '../types';
import { Badge, Card, InfoNote, SectionHeading } from './ui';

/**
 * Surfaces the result of the backend's grounding check. The point of this
 * component is honesty: if an evidence statement could not be matched against
 * the captured execution data, the reader is told so rather than the claim
 * being presented as verified.
 */
export function GroundingNotice({ grounding }: { grounding: GroundingReport | undefined }) {
  if (!grounding) return null;

  if (!grounding.confidenceAdjusted) {
    return (
      <p className="flex items-center gap-1.5 text-[11.5px] text-neutral-500 dark:text-neutral-400">
        <ShieldQuestion size={12} />
        All {grounding.evidenceChecked} evidence statement
        {grounding.evidenceChecked === 1 ? '' : 's'} matched the captured execution data.
      </p>
    );
  }

  return (
    <InfoNote tone="warn">
      <p className="font-medium">Grounding check flagged this analysis</p>
      <p className="mt-0.5">{grounding.note}</p>
      {grounding.unverifiedEvidence.length > 0 && (
        <ul className="mt-2 space-y-1">
          {grounding.unverifiedEvidence.map((e, i) => (
            <li key={i} className="text-[12px] opacity-90">
              • {e}
            </li>
          ))}
        </ul>
      )}
    </InfoNote>
  );
}

function confidenceTone(v: number) {
  return v >= 75 ? 'pass' : v >= 45 ? 'warn' : 'fail';
}

/**
 * Renders a failure analysis with evidence, hypothesis and recommendation kept
 * visually distinct, so an inferred cause can never read as a confirmed fact.
 */
export function FailureAnalysisPanel({ analysis }: { analysis: FailureAnalysis }) {
  const insufficient = /insufficient evidence/i.test(analysis.likelyRootCause);

  return (
    <Card>
      <SectionHeading
        title="AI failure analysis"
        description="Grounded in this execution's captured data and the recorded history of this test."
        action={
          <div className="flex items-center gap-2">
            <Badge tone="info">{analysis.category}</Badge>
            <Badge tone={confidenceTone(analysis.confidence)}>{analysis.confidence}% confidence</Badge>
          </div>
        }
      />

      <div className="space-y-5">
        {analysis.ruleBasedCategory !== analysis.category && (
          <InfoNote tone="skip">
            The deterministic rule-based classifier categorised this as{' '}
            <strong>{analysis.ruleBasedCategory}</strong>; the model chose{' '}
            <strong>{analysis.category}</strong>. Both are shown so you can judge the disagreement.
          </InfoNote>
        )}

        <Block
          icon={<FlaskConical size={13} />}
          label="Evidence"
          caption="Facts taken directly from the execution data."
          tone="neutral"
        >
          {analysis.evidence.length === 0 ? (
            <p className="text-[13px] text-neutral-500 dark:text-neutral-400">
              No evidence statements were produced.
            </p>
          ) : (
            <ul className="space-y-1.5">
              {analysis.evidence.map((e, i) => (
                <li key={i} className="flex gap-2 text-[13px] text-neutral-700 dark:text-neutral-300">
                  <span className="text-neutral-400">•</span>
                  <span>{e}</span>
                </li>
              ))}
            </ul>
          )}
        </Block>

        <Block
          icon={<Brain size={13} />}
          label="Likely root cause"
          caption="A hypothesis, not a confirmed diagnosis."
          tone={insufficient ? 'skip' : 'warn'}
        >
          <p className="text-[13px] text-neutral-800 dark:text-neutral-200">{analysis.likelyRootCause}</p>
          {analysis.reasoning && (
            <p className="mt-2 text-[12px] leading-relaxed text-neutral-500 dark:text-neutral-400">
              {analysis.reasoning}
            </p>
          )}
        </Block>

        <Block
          icon={<Target size={13} />}
          label="Recommended next step"
          caption="An action for a human to take."
          tone="info"
        >
          <p className="text-[13px] text-neutral-800 dark:text-neutral-200">{analysis.recommendedNextStep}</p>
        </Block>

        <Block
          icon={<Lightbulb size={13} />}
          label="Historical pattern"
          caption="Derived from runs recorded in this Command Center."
          tone="neutral"
        >
          <p className="text-[13px] text-neutral-700 dark:text-neutral-300">{analysis.historicalPattern}</p>
        </Block>

        <GroundingNotice grounding={analysis.grounding} />
      </div>
    </Card>
  );
}

function Block({
  icon, label, caption, tone, children,
}: {
  icon: React.ReactNode;
  label: string;
  caption: string;
  tone: 'neutral' | 'warn' | 'info' | 'skip';
  children: React.ReactNode;
}) {
  const accent =
    tone === 'warn' ? 'border-l-warn'
    : tone === 'info' ? 'border-l-brand-500'
    : tone === 'skip' ? 'border-l-neutral-300 dark:border-l-neutral-700'
    : 'border-l-line dark:border-l-neutral-700';

  return (
    <section className={`border-l-2 pl-3.5 ${accent}`}>
      <div className="mb-1.5">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-600 dark:text-neutral-300">
          {icon} {label}
        </p>
        <p className="mt-0.5 text-[11px] text-neutral-400 dark:text-neutral-500">{caption}</p>
      </div>
      {children}
    </section>
  );
}
