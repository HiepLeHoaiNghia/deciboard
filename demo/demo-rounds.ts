import type { Round } from '../src/core/round-types';

export type DemoPresetId = 'full' | 'arch';

export type DemoPreset = {
  id: DemoPresetId;
  label: string;
  target: string | null;
  round: Round;
};

const FULL_ROUND: Round = {
  id: 'demo-pricing-auth',
  title: 'Pricing Page & Auth Rollout',
  language: 'en',
  fidelity: 'real', // plan-exempt — a small part of issue 15. living-docs-exempt — demo data
  how: 'Pick an option on each card to preview live DOM mutations on the page or compare Flow/ERD diffs. Try picking Stateless JWT + Instant delete to trigger the Conflict Guard.',
  noPreference: 'No preference (the agent decides)',
  groups: [
    {
      id: 'ui',
      label: '1. Live UI Preview (Real DOM)',
      how: 'Click Show me to outline the target element, then click options to mutate the live page in place.'
    },
    {
      id: 'architecture',
      label: '2. Auth Architecture & Conflict Guard',
      how: 'Click Compare options on the diagram stage to highlight added (+), removed (-), and changed (~) nodes.'
    },
    {
      id: 'database',
      label: '3. Database Schema (ERD)',
      how: 'Compare normalized vs denormalized billing tables before writing a migration.'
    }
  ],
  conflicts: [
    {
      a: ['ARCH-1', 'jwt'],
      b: ['ARCH-2', 'instant-delete'],
      say: 'Stateless JWT has no server session store to delete immediately. Switch AUTH-1 to Redis Session, or pick Short TTL / Deny-list in ARCH-2.'
    }
  ],
  items: [
    {
      id: 'UI-1',
      kind: 'ui',
      group: 'ui',
      question: 'Which primary CTA wording and style should the Pro plan card use?',
      summary: 'Test conversion copy and visual emphasis directly on the live Pro card button.',
      why: 'The current "Get started" label is vague about whether a credit card is required upfront.',
      where: 'Pro plan card primary button on the pricing page.',
      target: '#hero-cta',
      example: 'Clicking "Start 14-day free trial" updates the button label and switches it to the high-contrast pill style.',
      onScreen: 'Updates the Pro plan CTA text and styling live without reloading the page.',
      options: [
        {
          value: 'trial-pill',
          label: 'Start 14-day free trial (high-contrast pill)',
          recommended: true,
          ops: [
            { op: 'setText', selector: '#hero-cta', text: 'Start 14-day free trial' },
            { op: 'addClass', selector: '#hero-cta', className: 'is-prominent' },
            { op: 'setText', selector: '#cta-caption', text: 'No credit card required · Cancel anytime' }
          ]
        },
        {
          value: 'instant-upgrade',
          label: 'Upgrade to Pro — $29/mo (direct)',
          ops: [
            { op: 'setText', selector: '#hero-cta', text: 'Upgrade to Pro — $29/mo' },
            { op: 'removeClass', selector: '#hero-cta', className: 'is-prominent' },
            { op: 'setText', selector: '#cta-caption', text: 'Instant access · Prorated billing' }
          ]
        },
        {
          value: 'keep-current',
          label: 'Keep current "Get started" button',
          ops: [
            { op: 'setText', selector: '#hero-cta', text: 'Get started' },
            { op: 'removeClass', selector: '#hero-cta', className: 'is-prominent' },
            { op: 'setText', selector: '#cta-caption', text: 'Billed monthly or annually' }
          ]
        }
      ]
    },
    {
      id: 'UI-2',
      kind: 'ui',
      group: 'ui',
      question: 'Should we insert an annual-discount banner above the pricing grid?',
      summary: 'Preview inserting a brand-new element above the pricing cards before writing JSX.',
      why: 'Annual plans improve cash flow, but adding a top banner increases vertical height above the fold.',
      where: 'Above the 3-column pricing grid on the pricing page.',
      target: '#pricing-grid',
      example: 'Choosing the promo banner injects a live discount bar directly above the plan cards.',
      onScreen: 'Inserts or removes the annual-savings announcement strip above the pricing grid.',
      options: [
        {
          value: 'promo-banner',
          label: 'Insert "Save 20% on annual billing" strip',
          recommended: true,
          ops: [
            {
              op: 'insert',
              selector: '#pricing-grid',
              where: 'before',
              html: '<div class="promo-strip" role="status"><strong>Annual offer:</strong> Save 20% on Pro and Team plans — two months free.</div>'
            }
          ]
        },
        {
          value: 'no-banner',
          label: 'Keep header minimal (no extra banner)',
          ops: []
        }
      ]
    },
    {
      id: 'ARCH-1',
      kind: 'architecture',
      group: 'architecture',
      question: 'How should the API gateway verify user sessions?',
      summary: 'Stateless JWT saves a network hop; Redis sessions allow instant server-side revocation.',
      why: 'Every API request passes through the gateway, so auth verification sits on the p99 latency path.',
      where: 'API Gateway auth middleware shared across all backend services.',
      example: 'JWT verifies locally in ~0.1ms; Redis Session adds a 2ms lookup but supports immediate logout.',
      onScreen: 'Architecture diagram updates to show or remove the Redis session store.',
      diagram: 'flow [LR]\nClient -> Gateway: HTTP request\nGateway -> Auth: verify identity\nGateway -> API: forward request',
      options: [
        {
          value: 'jwt',
          label: 'Stateless JWT (EdDSA local verify, 0ms hop)',
          recommended: true,
          diagram: 'flow [LR]\nClient -> Gateway: Bearer JWT\nGateway -> *KeyCache: verify signature\nGateway -> API: forward claims'
        },
        {
          value: 'redis-session',
          label: 'Centralized Redis Session (2ms lookup)',
          diagram: 'flow [LR]\nClient -> Gateway: Session cookie\nGateway -> Auth: validate SID\nAuth -> *[(Redis)]: read session\nGateway -> API: forward user'
        }
      ]
    },
    {
      id: 'ARCH-2',
      kind: 'architecture',
      group: 'architecture',
      question: 'How should compromised tokens be revoked after password reset?',
      summary: 'Notice: picking "Instant session delete" while ARCH-1 is Stateless JWT triggers the Conflict Guard.',
      why: 'Security requires locking out stolen credentials quickly without breaking stateless assumptions.',
      where: 'Password reset and "Sign out all devices" endpoint.',
      example: 'With JWT, use short 15m TTL or a compact deny-list; with Redis Session, delete the key directly.',
      onScreen: 'Updates the revocation flow and activates Conflict Guard if incompatible with ARCH-1.',
      diagram: 'flow [LR]\nResetAPI -> Auth: revoke user\nAuth -> Gateway: enforce logout',
      options: [
        {
          value: 'short-ttl',
          label: '15-minute access TTL + refresh token revoke',
          recommended: true,
          diagram: 'flow [LR]\nResetAPI -> *[(RefreshDB)]: revoke refresh\nClient -> Gateway: wait up to 15m'
        },
        {
          value: 'instant-delete',
          label: 'Instant session delete in Redis (conflicts with JWT)',
          diagram: 'flow [LR]\nResetAPI -> *[(Redis)]: DEL session:*\nGateway -> *[(Redis)]: reject next call'
        }
      ]
    },
    {
      id: 'DB-1',
      kind: 'database',
      group: 'database',
      question: 'Should invoices store a denormalized customer email snapshot?',
      summary: 'Compare 3NF join vs snapshot column on the ERD stage using Compare options.',
      why: 'If a customer changes their email later, historical tax receipts must still reflect who was billed.',
      where: 'PostgreSQL billing schema (`users` and `invoices` tables).',
      example: 'Denormalized adds `billed_email` and `tax_id` directly on `invoices` so receipts never drift.',
      onScreen: 'ERD highlights the added snapshot columns when compared side by side.',
      diagram: 'er [LR]\nusers:\n  - id [uuid] [PK]\n  - email [text]\ninvoices:\n  - id [uuid] [PK]\n  - user_id [uuid] [FK]\n  - total_cents [int]\nusers 1--* invoices: owns',
      options: [
        {
          value: 'snapshot',
          label: 'Add immutable billed_email snapshot column',
          recommended: true,
          diagram: 'er [LR]\nusers:\n  - id [uuid] [PK]\n  - email [text]\ninvoices:\n  - id [uuid] [PK]\n  - user_id [uuid] [FK]\n  - billed_email [text]\n  - total_cents [int]\nusers 1--* invoices: owns'
        },
        {
          value: 'strict-3nf',
          label: 'Strict 3NF (always JOIN users.email)',
          diagram: 'er [LR]\nusers:\n  - id [uuid] [PK]\n  - email [text]\ninvoices:\n  - id [uuid] [PK]\n  - user_id [uuid] [FK]\n  - total_cents [int]\nusers 1--* invoices: owns'
        }
      ]
    }
  ]
};

const ARCH_ONLY_ROUND: Round = {
  ...FULL_ROUND,
  id: 'demo-arch-erd-compare',
  title: 'Architecture & ERD Visual Diff',
  how: 'Full-width diagram mode (no web target required). Click Compare options to inspect exact structural diffs (+ added, - removed, ~ changed).',
  groups: FULL_ROUND.groups.filter((g) => g.id !== 'ui'),
  items: FULL_ROUND.items.filter((i) => i.group !== 'ui')
};

export const DEMO_PRESETS: Record<DemoPresetId, DemoPreset> = {
  full: {
    id: 'full',
    label: 'Live UI + Architecture',
    target: './target-app.html',
    round: FULL_ROUND
  },
  arch: {
    id: 'arch',
    label: 'Architecture & ERD Only',
    target: null,
    round: ARCH_ONLY_ROUND
  }
};
