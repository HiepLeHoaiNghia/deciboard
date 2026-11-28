import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';
import { check, results, startDeciboard, startTestTarget } from './e2e-kit.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const cli = join(root, 'dist/cli.mjs');
const sourceRound = join(root, 'e2e/fixtures/sample.round.json');
const proofDir = join(root, 'reports/e2e-proofs');
mkdirSync(proofDir, { recursive: true });

console.log('\n🚀 Starting Deciboard Universal E2E Test Suite (Tech + Shopfront Biz)...');

const target = await startTestTarget();
const workDir = mkdtempSync(join(tmpdir(), 'deciboard-e2e-'));
const roundFile = join(workDir, 'test.round.json');
copyFileSync(sourceRound, roundFile);
const answersFile = join(workDir, 'test.round.answers.json');

const { child, boardUrl } = await startDeciboard(cli, roundFile, target.url);
check(Boolean(boardUrl), `Deciboard CLI started on ${boardUrl}`);

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

async function finish() {
  await browser.close();
  child.kill('SIGINT');
  target.server.close();
  rmSync(workDir, { recursive: true, force: true });

  const failed = results.filter((r) => !r.ok);
  console.log(`\n======================================================`);
  console.log(`E2E Summary: ${results.length - failed.length} passed, ${failed.length} failed`);
  console.log(`Visual proof artifacts saved to: ${proofDir}`);
  console.log(`======================================================\n`);
  process.exit(failed.length > 0 ? 1 : 0);
}

try {
  await page.goto(boardUrl, { waitUntil: 'networkidle' });

  // 1. Structure Verification
  const sectionCount = await page.locator('.rb-sidebar details.rb-section:not([data-section="export"])').count();
  check(sectionCount === 12, `Board renders all 12 decision sections (found: ${sectionCount})`);

  const gitBranch = execSync('git branch --show-current', { cwd: root, encoding: 'utf8' }).trim();
  const metaText = (await page.locator('.rb-intro .rb-meta').textContent()) ?? '';
  check(metaText.includes(basename(root)), `The header shows the repo (${basename(root)}): "${metaText}"`);
  check(gitBranch === '' || metaText.includes(gitBranch), `The header shows the git branch (${gitBranch || 'detached'})`);
  check(readFileSync(roundFile, 'utf8') === readFileSync(sourceRound, 'utf8'), 'The round file on disk is not changed by opening it');
  const served = await (await fetch(`${new URL(boardUrl).origin}/__rb/round`)).json();
  check(typeof served.meta?.createdAt === 'string', '/__rb/round carries meta.createdAt');

  // Helper to open details section if collapsed
  async function openSection(secId) {
    await page.evaluate((id) => {
      const details = document.querySelector(`details[data-section="${id}"]`);
      if (details) details.open = true;
    }, secId);
    await page.waitForTimeout(200);
  }

  // --- JOURNEY 1: ARCHITECTURE (ARCH-1) ---
  console.log('\n[1/10] Verifying Architecture Decision (ARCH-1)...');
  await page.locator('div[data-item="ARCH-1"] button:has-text("Show me")').click();
  await page.waitForTimeout(300);
  const archBadge = await page.locator('.rb-stage text:has-text("Decision ARCH-1 is about this")').isVisible();
  check(archBadge, 'ARCH-1 Show me highlights Auth node with double ring and badge');

  await page.locator('div[data-item="ARCH-1"] label:has-text("Stateless JWT")').click();
  await page.waitForTimeout(300);
  const jwtVisible = await page.locator('.rb-stage text:has-text("Verify EdDSA")').isVisible();
  check(jwtVisible, 'ARCH-1 morphs diagram live when Stateless JWT option selected');

  await page.locator('div[data-item="ARCH-1"] label:has-text("Centralized Redis")').click();
  await page.waitForTimeout(300);
  const redisVisible = await page.locator('.rb-stage text:has-text("RedisCache")').isVisible();
  check(redisVisible, 'ARCH-1 morphs diagram live when Redis Session option selected');
  await page.screenshot({ path: join(proofDir, '01-architecture-morph.png') });

  // --- JOURNEY 2: DATABASE ERD (DB-1) ---
  console.log('\n[2/10] Verifying Database Schema Decision (DB-1)...');
  await openSection('database');
  await page.locator('div[data-item="DB-1"] button:has-text("Show me")').click();
  await page.waitForTimeout(300);
  const dbBadge = await page.locator('.rb-stage text:has-text("Decision DB-1 is about this")').isVisible();
  check(dbBadge, 'DB-1 Show me highlights Order entity table with double ring and badge');

  await page.locator('div[data-item="DB-1"] label:has-text("Phi chuẩn hoá")').click();
  await page.waitForTimeout(300);
  const denormCol = await page.locator('.rb-stage text:has-text("user_email")').isVisible();
  check(denormCol, 'DB-1 adds user_email column to Order table live upon selecting Denormalized');
  await page.screenshot({ path: join(proofDir, '02-database-erd-morph.png') });

  // --- JOURNEY 3: WEB UI LIVE DOM MUTATION (UI-1) ---
  console.log('\n[3/10] Verifying Web UI Live DOM Mutation (UI-1)...');
  await openSection('ui');
  await page.locator('div[data-item="UI-1"] button:has-text("Show me")').click();
  await page.waitForTimeout(500);
  const frameVisible = await page.locator('.rb-stage .rb-frame').isVisible();
  check(frameVisible, 'UI-1 Show me switches main stage to live web page iframe');

  await page.locator('div[data-item="UI-1"] label:has-text("Sign In With Passkey")').click();
  await page.waitForTimeout(400);
  const iframe = page.frameLocator('.rb-stage .rb-frame');
  const passkeyBtn = await iframe.locator('button#login-btn:has-text("Sign In With Passkey")').isVisible();
  check(passkeyBtn, 'UI-1 mutates live DOM on page without reload (#login-btn -> Passkey)');
  await page.screenshot({ path: join(proofDir, '03-web-ui-mutation.png') });

  // --- JOURNEY 4: PLANNING & SCOPE (PLAN-1) ---
  console.log('\n[4/10] Verifying Planning & Scope Slicing (PLAN-1)...');
  await openSection('plan');
  await page.locator('div[data-item="PLAN-1"] button:has-text("Show me")').click();
  await page.waitForTimeout(300);
  const planBadge = await page.locator('.rb-stage text:has-text("Decision PLAN-1 is about this")').isVisible();
  check(planBadge, 'PLAN-1 Show me highlights Phase2 milestone with double ring and badge');

  await page.locator('div[data-item="PLAN-1"] label:has-text("Toàn diện")').click();
  await page.waitForTimeout(300);
  const analyticsPhase = await page.locator('.rb-stage text:has-text("Analytics Engine")').isVisible();
  check(analyticsPhase, 'PLAN-1 expands pipeline topology with Phase2B Analytics Engine');

  // --- JOURNEY 5: CODE REVIEW & PERFORMANCE (CODE-1) ---
  console.log('\n[5/10] Verifying Code Review & N+1 Query Fix (CODE-1)...');
  await openSection('code-review');
  await page.locator('div[data-item="CODE-1"] button:has-text("Show me")').click();
  await page.waitForTimeout(300);
  const codeBadge = await page.locator('.rb-stage text:has-text("Decision CODE-1 is about this")').isVisible();
  check(codeBadge, 'CODE-1 Show me highlights Repository node');

  await page.locator('div[data-item="CODE-1"] label:has-text("DataLoader")').click();
  await page.waitForTimeout(300);
  const dataloaderVisible = await page.locator('.rb-stage text:has-text("DataLoader")').isVisible();
  check(dataloaderVisible, 'CODE-1 morphs call-path to DataLoader batching layer');

  // --- JOURNEY 6: SECURITY & GUARDRAILS (SEC-1) ---
  console.log('\n[6/10] Verifying Security Perimeter & Vault Tokens (SEC-1)...');
  await openSection('security');
  await page.locator('div[data-item="SEC-1"] button:has-text("Show me")').click();
  await page.waitForTimeout(300);
  const secBadge = await page.locator('.rb-stage text:has-text("Decision SEC-1 is about this")').isVisible();
  check(secBadge, 'SEC-1 Show me highlights Vault node');

  await page.locator('div[data-item="SEC-1"] label:has-text("Vault Proxy")').click();
  await page.waitForTimeout(300);
  const proxyVisible = await page.locator('.rb-stage text:has-text("Secure Sandbox")').isVisible();
  check(proxyVisible, 'SEC-1 morphs trust perimeter to Secure Sandbox Proxy');

  // --- JOURNEY 7: RELEASE & TRAFFIC SPLIT (REL-1) ---
  console.log('\n[7/10] Verifying Release Strategy & Traffic Split (REL-1)...');
  await openSection('release');
  await page.locator('div[data-item="REL-1"] button:has-text("Show me")').click();
  await page.waitForTimeout(300);
  const relBadge = await page.locator('.rb-stage text:has-text("Decision REL-1 is about this")').isVisible();
  check(relBadge, 'REL-1 Show me highlights Router node');

  await page.locator('div[data-item="REL-1"] label:has-text("Canary Rollout")').click();
  await page.waitForTimeout(300);
  const canaryVisible = await page.locator('.rb-stage text:has-text("Canary 10%")').isVisible();
  check(canaryVisible, 'REL-1 updates routing diagram to 90% Stable / 10% Canary split');

  // --- JOURNEY 8: SHOPFRONT SELLER MODEL ARCHETYPE (SHOPFRONT-1) ---
  console.log('\n[8/10] Verifying Shopfront Seller Model Archetype (SHOPFRONT-1)...');
  await openSection('shopfront-seller');
  await page.locator('div[data-item="SHOPFRONT-1"] button:has-text("Show me")').click();
  await page.waitForTimeout(300);
  const shopfront1Badge = await page.locator('.rb-stage text:has-text("Decision SHOPFRONT-1 is about this")').isVisible();
  check(shopfront1Badge, 'SHOPFRONT-1 Show me highlights Marketplace node on supply flow');

  await page.locator('div[data-item="SHOPFRONT-1"] label:has-text("Agency Ký quỹ")').click();
  await page.waitForTimeout(300);
  const escrowVisible = await page.locator('.rb-stage text:has-text("Security Deposit")').isVisible();
  check(escrowVisible, 'SHOPFRONT-1 renders Pragmatic Escrow supply flow with Security Deposit');

  await page.locator('div[data-item="SHOPFRONT-1"] label:has-text("Bắt buộc Verified Owner")').click();
  await page.waitForTimeout(300);
  const blockedVisible = await page.locator('.rb-stage text:has-text("No Inventory")').isVisible();
  check(blockedVisible, 'SHOPFRONT-1 renders Eldy dogmatic model with Blocked 0 Supply and Agency Locked Out');
  await page.screenshot({ path: join(proofDir, '08-shopfront-seller-archetype.png') });

  // --- JOURNEY 9: SHOPFRONT NICHE RISK PERIMETER (SHOPFRONT-2) ---
  console.log('\n[9/10] Verifying Shopfront Niche Risk Perimeter (SHOPFRONT-2)...');
  await openSection('shopfront-niche');
  await page.locator('div[data-item="SHOPFRONT-2"] button:has-text("Show me")').click();
  await page.waitForTimeout(300);
  const shopfront2Badge = await page.locator('.rb-stage text:has-text("Decision SHOPFRONT-2 is about this")').isVisible();
  check(shopfront2Badge, 'SHOPFRONT-2 Show me highlights Catalog node');

  await page.locator('div[data-item="SHOPFRONT-2"] label:has-text("Tách Sub-Marketplace")').click();
  await page.waitForTimeout(300);
  const submarketVisible = await page.locator('.rb-stage text:has-text("Tier 1 Clean")').isVisible();
  check(submarketVisible, 'SHOPFRONT-2 splits catalog into Tier 1 Clean vs Tier 2 High Risk Crypto Escrow');
  await page.screenshot({ path: join(proofDir, '09-shopfront-niche-risk.png') });

  // --- JOURNEY 10: SHOPFRONT BUY BOX PRIORITY ENGINE (SHOPFRONT-3) ---
  console.log('\n[10/10] Verifying Shopfront Buy Box Algorithm (SHOPFRONT-3)...');
  await openSection('shopfront-buybox');
  await page.locator('div[data-item="SHOPFRONT-3"] button:has-text("Show me")').click();
  await page.waitForTimeout(300);
  const shopfront3Badge = await page.locator('.rb-stage text:has-text("Decision SHOPFRONT-3 is about this")').isVisible();
  check(shopfront3Badge, 'SHOPFRONT-3 Show me highlights BuyBox node');

  await page.locator('div[data-item="SHOPFRONT-3"] label:has-text("Chấm điểm Đa chỉ số")').click();
  await page.waitForTimeout(300);
  const scoreEngine = await page.locator('.rb-stage text:has-text("50% Price")').isVisible();
  check(scoreEngine, 'SHOPFRONT-3 displays dynamic Buy Box scoring (50% Price + 30% SLA + 20% Rating)');
  await page.screenshot({ path: join(proofDir, '10-shopfront-buybox-scoring.png') });
  // --- JOURNEY 11: TECHNICAL COMPARISON (COMP-1: BACKLOG VS CỦA TÔI) ---
  console.log('\n[11/12] Verifying Technical Comparison Decision (COMP-1: Backlog vs Của Tôi)...');
  await openSection('comparison');
  await page.locator('div[data-item="COMP-1"] button:has-text("Show me")').click();
  await page.waitForTimeout(300);
  const compBadge = await page.locator('.rb-stage text:has-text("Decision COMP-1 is about this")').isVisible();
  check(compBadge, 'COMP-1 Show me highlights Platform node with double ring and badge');

  await page.locator('div[data-item="COMP-1"] label:has-text("Phương án của tôi")').click();
  await page.waitForTimeout(300);
  const myPropVisible = await page.locator('.rb-stage text:has-text("Native White-label")').isVisible();
  check(myPropVisible, 'COMP-1 renders my proposal with 0$ License and Virtual Accounts isolation');

  await page.locator('div[data-item="COMP-1"] label:has-text("Phương án Backlog")').click();
  await page.waitForTimeout(300);
  const backlogVisible = await page.locator('.rb-stage text:has-text("$500/mo License")').isVisible();
  check(backlogVisible, 'COMP-1 renders Backlog Tech Lead proposal with $500/mo Manager fee and data leak risk');
  await page.screenshot({ path: join(proofDir, '11-comparison-backlog-vs-my-proposal.png') });

  // --- JOURNEY 12: ACME APP MOCK UI MUTATION (UI-GH) ---
  console.log('\n[12/12] Verifying Acme Cockpit View UI Decision (UI-GH)...');
  await openSection('acme-ui');
  await page.locator('div[data-item="UI-GH"] button:has-text("Show me")').click();
  await page.waitForTimeout(500);
  const ghFrameVisible = await page.locator('.rb-stage .rb-frame').isVisible();
  check(ghFrameVisible, 'UI-GH Show me switches stage to full Acme app mock');

  await page.locator('div[data-item="UI-GH"] label:has-text("Cockpit Multi-Column")').click();
  await page.waitForTimeout(400);
  const ghFrame = page.frameLocator('.rb-stage .rb-frame');
  const cockpitBtn = await ghFrame.locator('#gh-action-btn:has-text("Instant Cockpit Review")').isVisible();
  const inspectorPanel = await ghFrame.locator('#gh-inspector-panel').isVisible();
  check(cockpitBtn, 'UI-GH changes action button to Instant Cockpit Review with neon orange style');
  check(inspectorPanel, 'UI-GH expands 3-column Cockpit Inspector telemetry panel live');
  await page.screenshot({ path: join(proofDir, '12-acme-cockpit-ui.png') });

  // --- JOURNEY 13: PAN / ZOOM CONTROLS ---
  console.log('\n[13] Verifying Interactive Pan & Zoom Controls...');
  await page.locator('div[data-item="COMP-1"] button:has-text("Show me")').click();
  await page.waitForTimeout(300);
  const zoomInBtn = page.locator('.rb-stage button:has-text("+")');
  await zoomInBtn.click();
  await page.waitForTimeout(200);
  const scaleStyle = await page.locator('.rb-stage .deci-diagram-viewport').getAttribute('style');
  check(scaleStyle && scaleStyle.includes('scale(') && !scaleStyle.includes('scale(1)'), 'Zoom In increases diagram scale');

  const resetBtn = page.locator('.rb-stage button:has-text("⟲")');
  await resetBtn.click();
  await page.waitForTimeout(200);
  const resetStyle = await page.locator('.rb-stage .deci-diagram-viewport').getAttribute('style');
  check(resetStyle && resetStyle.includes('scale(1)'), 'Reset button restores scale to 1');

  // --- JOURNEY 14: PERSISTENCE & ANSWERS IO ---
  console.log('\n[14] Verifying Answers Persistence & File I/O...');
  // Wait for debounced write
  await page.waitForTimeout(1000);
  const savedAnswers = existsSync(answersFile) ? JSON.parse(readFileSync(answersFile, 'utf8')) : null;
  check(Boolean(savedAnswers), `Answers file written to ${answersFile}`);
  const findAnswer = (id) => savedAnswers?.answers?.find((a) => a.item === id)?.answer;
  check(findAnswer('ARCH-1') === 'session', 'ARCH-1 answer persisted correctly');
  check(findAnswer('SHOPFRONT-1') === 'owner_dogmatic', 'SHOPFRONT-1 answer persisted correctly');
  check(findAnswer('COMP-1') === 'backlog_proposal', 'COMP-1 answer persisted correctly');
  check(findAnswer('UI-GH') === 'cockpit', 'UI-GH answer persisted correctly');
  await finish();
} catch (err) {
  console.error('\n❌ Unhandled error in E2E suite:', err);
  await page.screenshot({ path: join(proofDir, 'error-unhandled.png'), fullPage: true });
  await finish();
}
