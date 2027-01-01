import "server-only";

import { and, eq, isNull, like, ne, not, or, sql } from "drizzle-orm";

import { taxDocumentForExport } from "@/lib/billing/tax-document-shared";
import { revealBudgetEntryNotes } from "@/lib/captain/budget/budget-entry-notes-crypto";
import { toExportedAuditRows } from "@/lib/captain/core/data-export-audit-shared";
import { toExportedImportJob } from "@/lib/captain/core/data-export-import-job-shared";
import {
  omitInjectedHouseholdId,
  savingsGoalLinksForExport,
  toExportedFeedbackRow,
  toExportedTwoFactor,
} from "@/lib/captain/core/data-export-shared";
import {
  omitExportSecrets,
  sanitizeSettingsForExport,
} from "@/lib/captain/core/export-sanitize";
import {
  getBookHouseholdIdForUser,
  revealBudgetTransactionRows,
  revealRowsAccountBookFields,
  revealRowsBookFields,
} from "@/lib/captain/crypto/household-envelope";
import { withServiceDb, withUserDb } from "@/lib/db";
import {
  profiles,
  signupAttributions,
  userSettings,
  users,
} from "@/lib/db/auth-schema";
import {
  billingBtcpayInvoices,
  billingDonationEvents,
  billingTaxDocuments,
} from "@/lib/db/billing-schema";
import {
  captainSecurityMailSends,
  captainSessions,
} from "@/lib/db/captain-sessions-schema";
import {
  accountMergeBatches,
  accountStatements,
  accounts,
  aiConversations,
  aiInsightsCache,
  aisImportWipeBatches,
  alerts,
  auditLog,
  aumSnapshots,
  bankAisConnections,
  btcWatchConnections,
  budgetEntries,
  budgetReceiptLines,
  budgetReceiptMatches,
  budgetRules,
  budgetTransactions,
  closedPositionsLegacy,
  dividendsLegacy,
  emailConsent,
  etoroConnectCashAccounts,
  etoroConnectConnections,
  helpArticleVotes,
  holdings,
  householdContracts,
  householdInvites,
  householdMembers,
  households,
  ibkrConnectCashAccounts,
  ibkrConnectConnections,
  importJobs,
  momentumSignals,
  overviewInsightStates,
  receivableEvents,
  receivableMatchRejects,
  receivableTerms,
  savingsGoalAccounts,
  savingsGoals,
  statementMarks,
  statementSleeves,
  transactions,
  userFeedback,
  userInstruments,
  watchlist,
  watchlistStockScans,
  wealthapiConnectCashAccounts,
  wealthapiConnectConnections,
  whatsNewDismissals,
  whatsNewVotes,
  yearEndAum,
} from "@/lib/db/domain-schema";
import {
  householdBilling,
  householdEntitlementOverrides,
} from "@/lib/db/entitlements-schema";
import { captainPasskeys } from "@/lib/db/passkey-schema";
import { tradingviewSignals } from "@/lib/db/tradingview-schema";
import { captainTotp } from "@/lib/db/two-factor-schema";

/** Full GDPR-style JSON dump for the signed-in captain. */
export async function exportCaptainData(userId: string) {
  const [payload, totpRows, passkeyRows] = await Promise.all([
    withUserDb(userId, async (db) => {
      const [
        profileRows,
        userRows,
        settings,
        accountRows,
        holdingRows,
        statementSleeveRows,
        statementMarkRows,
        transactionRows,
        closedRows,
        dividendRows,
        budgetRows,
        savingsGoalRows,
        savingsGoalAccountRows,
        budgetTxRows,
        budgetRuleRows,
        aumRows,
        yearEndRows,
        alertRows,
        watchlistRows,
        importRows,
        aiRows,
        momentumRows,
        auditRows,
        notesConsentRows,
        receiptMatchRows,
        receiptLineRows,
        contractRows,
        statementRows,
        aisRows,
        etoroRows,
        wealthapiRows,
        ibkrRows,
        btcRows,
        sessionRows,
        feedbackRows,
        signupAttributionRows,
        householdRows,
        memberRows,
        inviteRows,
        billingRows,
        entitlementRows,
        donationRows,
        btcpayRows,
        taxDocumentRows,
        instrumentRows,
        etoroCashRows,
        wealthapiCashRows,
        ibkrCashRows,
        scanRows,
        insightStateRows,
        insightCacheRows,
        helpVoteRows,
        wipeRows,
        mergeBatchRows,
        securityMailRows,
        receivableTermRows,
        receivableEventRows,
        receivableRejectRows,
        whatsNewDismissalRows,
        whatsNewVoteRows,
        tradingViewSignalRows,
      ] = await Promise.all([
        db.select().from(profiles).where(eq(profiles.id, userId)),
        db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            emailVerified: users.emailVerified,
            image: users.image,
          })
          .from(users)
          .where(eq(users.id, userId)),
        db.select().from(userSettings).where(eq(userSettings.userId, userId)),
        db.select().from(accounts).where(eq(accounts.userId, userId)),
        db.select().from(holdings).where(eq(holdings.userId, userId)),
        db
          .select()
          .from(statementSleeves)
          .where(eq(statementSleeves.userId, userId)),
        db
          .select()
          .from(statementMarks)
          .where(eq(statementMarks.userId, userId)),
        db.select().from(transactions).where(eq(transactions.userId, userId)),
        db
          .select()
          .from(closedPositionsLegacy)
          .where(eq(closedPositionsLegacy.userId, userId)),
        db
          .select()
          .from(dividendsLegacy)
          .where(eq(dividendsLegacy.userId, userId)),
        db.select().from(budgetEntries).where(eq(budgetEntries.userId, userId)),
        db.select().from(savingsGoals).where(eq(savingsGoals.userId, userId)),
        db
          .select()
          .from(savingsGoalAccounts)
          .where(
            sql`${savingsGoalAccounts.goalId} in (select ${savingsGoals.id} from ${savingsGoals} where ${savingsGoals.userId} = ${userId})`,
          ),
        db
          .select()
          .from(budgetTransactions)
          .where(eq(budgetTransactions.userId, userId)),
        db.select().from(budgetRules).where(eq(budgetRules.userId, userId)),
        db.select().from(aumSnapshots).where(eq(aumSnapshots.userId, userId)),
        db.select().from(yearEndAum).where(eq(yearEndAum.userId, userId)),
        db.select().from(alerts).where(eq(alerts.userId, userId)),
        db.select().from(watchlist).where(eq(watchlist.userId, userId)),
        db.select().from(importJobs).where(eq(importJobs.userId, userId)),
        db
          .select({
            id: aiConversations.id,
            userId: aiConversations.userId,
            title: aiConversations.title,
            messages: aiConversations.messages,
            contextFingerprint: aiConversations.contextFingerprint,
            contextMode: aiConversations.contextMode,
            contextYear: aiConversations.contextYear,
            contextMonth: aiConversations.contextMonth,
            createdAt: aiConversations.createdAt,
            updatedAt: aiConversations.updatedAt,
          })
          .from(aiConversations)
          .where(eq(aiConversations.userId, userId)),
        db
          .select()
          .from(momentumSignals)
          .where(eq(momentumSignals.userId, userId)),
        db
          .select()
          .from(auditLog)
          .where(
            and(
              eq(auditLog.userId, userId),
              or(
                isNull(auditLog.entityType),
                ne(auditLog.entityType, "rate_limit"),
              ),
              not(like(auditLog.action, "cron.%")),
            ),
          ),
        db.select().from(emailConsent).where(eq(emailConsent.userId, userId)),
        db
          .select()
          .from(budgetReceiptMatches)
          .where(eq(budgetReceiptMatches.userId, userId)),
        db
          .select()
          .from(budgetReceiptLines)
          .where(eq(budgetReceiptLines.userId, userId)),
        db
          .select()
          .from(householdContracts)
          .where(eq(householdContracts.userId, userId)),
        db
          .select()
          .from(accountStatements)
          .where(eq(accountStatements.userId, userId)),
        db
          .select({
            id: bankAisConnections.id,
            userId: bankAisConnections.userId,
            accountId: bankAisConnections.accountId,
            provider: bankAisConnections.provider,
            institutionId: bankAisConnections.institutionId,
            institutionName: bankAisConnections.institutionName,
            ibanMasked: bankAisConnections.ibanMasked,
            remoteKind: bankAisConnections.remoteKind,
            remoteDisplayName: bankAisConnections.remoteDisplayName,
            remoteHolderName: bankAisConnections.remoteHolderName,
            status: bankAisConnections.status,
            lastSyncedAt: bankAisConnections.lastSyncedAt,
            createdAt: bankAisConnections.createdAt,
          })
          .from(bankAisConnections)
          .where(eq(bankAisConnections.userId, userId)),
        db
          .select({
            id: etoroConnectConnections.id,
            userId: etoroConnectConnections.userId,
            accountId: etoroConnectConnections.accountId,
            displayUsername: etoroConnectConnections.displayUsername,
            cidLast4: etoroConnectConnections.cidLast4,
            status: etoroConnectConnections.status,
            lastSyncedAt: etoroConnectConnections.lastSyncedAt,
            createdAt: etoroConnectConnections.createdAt,
          })
          .from(etoroConnectConnections)
          .where(eq(etoroConnectConnections.userId, userId)),
        db
          .select({
            id: wealthapiConnectConnections.id,
            userId: wealthapiConnectConnections.userId,
            accountId: wealthapiConnectConnections.accountId,
            bankSlug: wealthapiConnectConnections.bankSlug,
            brandLabel: wealthapiConnectConnections.brandLabel,
            status: wealthapiConnectConnections.status,
            lastSyncedAt: wealthapiConnectConnections.lastSyncedAt,
            createdAt: wealthapiConnectConnections.createdAt,
          })
          .from(wealthapiConnectConnections)
          .where(eq(wealthapiConnectConnections.userId, userId)),
        db
          .select({
            id: ibkrConnectConnections.id,
            userId: ibkrConnectConnections.userId,
            accountId: ibkrConnectConnections.accountId,
            accountLast4: ibkrConnectConnections.accountLast4,
            status: ibkrConnectConnections.status,
            lastSyncedAt: ibkrConnectConnections.lastSyncedAt,
            createdAt: ibkrConnectConnections.createdAt,
          })
          .from(ibkrConnectConnections)
          .where(eq(ibkrConnectConnections.userId, userId)),
        db
          .select({
            // Fingerprint and status only. The xpub, the balance, and the
            // in-progress scan cursors stay out: secrets or sync machinery.
            id: btcWatchConnections.id,
            userId: btcWatchConnections.userId,
            accountId: btcWatchConnections.accountId,
            xpubFingerprint: btcWatchConnections.xpubFingerprint,
            scriptType: btcWatchConnections.scriptType,
            indexerDisplayHost: btcWatchConnections.indexerDisplayHost,
            status: btcWatchConnections.status,
            lastSyncedAt: btcWatchConnections.lastSyncedAt,
            createdAt: btcWatchConnections.createdAt,
          })
          .from(btcWatchConnections)
          .where(eq(btcWatchConnections.userId, userId)),
        db
          .select({
            id: captainSessions.id,
            userId: captainSessions.userId,
            createdAt: captainSessions.createdAt,
            lastSeenAt: captainSessions.lastSeenAt,
            revokedAt: captainSessions.revokedAt,
            deviceLabel: captainSessions.deviceLabel,
            country: captainSessions.country,
            city: captainSessions.city,
          })
          .from(captainSessions)
          .where(eq(captainSessions.userId, userId)),
        db
          .select({
            createdAt: userFeedback.createdAt,
            pageUrl: userFeedback.pageUrl,
            body: userFeedback.body,
            replyRequested: userFeedback.replyRequested,
            status: userFeedback.status,
          })
          .from(userFeedback)
          .where(eq(userFeedback.userId, userId)),
        db
          .select({
            plan: signupAttributions.plan,
            source: signupAttributions.source,
            ref: signupAttributions.ref,
            code: signupAttributions.code,
            utmSource: signupAttributions.utmSource,
            utmMedium: signupAttributions.utmMedium,
            utmCampaign: signupAttributions.utmCampaign,
            utmContent: signupAttributions.utmContent,
            utmTerm: signupAttributions.utmTerm,
            createdAt: signupAttributions.createdAt,
          })
          .from(signupAttributions)
          .where(eq(signupAttributions.userId, userId)),
        db
          .select({
            id: households.id,
            name: households.name,
            ownerId: households.ownerId,
            aiAutoDisabled: households.aiAutoDisabled,
            aiAutoDisabledAt: households.aiAutoDisabledAt,
            isDemo: households.isDemo,
            demoResetAt: households.demoResetAt,
            createdAt: households.createdAt,
          })
          .from(households)
          .innerJoin(
            householdMembers,
            eq(householdMembers.householdId, households.id),
          )
          .where(eq(householdMembers.userId, userId)),
        db
          .select({
            householdId: householdMembers.householdId,
            userId: householdMembers.userId,
            role: householdMembers.role,
            joinedAt: householdMembers.joinedAt,
          })
          .from(householdMembers)
          .where(eq(householdMembers.userId, userId)),
        db
          .select({
            id: householdInvites.id,
            householdId: householdInvites.householdId,
            email: householdInvites.email,
            role: householdInvites.role,
            invitedBy: householdInvites.invitedBy,
            expiresAt: householdInvites.expiresAt,
            acceptedAt: householdInvites.acceptedAt,
            revokedAt: householdInvites.revokedAt,
            createdAt: householdInvites.createdAt,
          })
          .from(householdInvites),
        db
          .select({
            householdId: householdBilling.householdId,
            planId: householdBilling.planId,
            billingMode: householdBilling.billingMode,
            stripeCustomerId: householdBilling.stripeCustomerId,
            stripeSubscriptionId: householdBilling.stripeSubscriptionId,
            subscriptionStatus: householdBilling.subscriptionStatus,
            currentPeriodEnd: householdBilling.currentPeriodEnd,
            paymentMethod: householdBilling.paymentMethod,
            btcpayInvoiceId: householdBilling.btcpayInvoiceId,
            supporterTier: householdBilling.supporterTier,
            supporterSince: householdBilling.supporterSince,
            compedUntil: householdBilling.compedUntil,
            signupTrialUsedAt: householdBilling.signupTrialUsedAt,
            firstPaidAt: householdBilling.firstPaidAt,
            updatedAt: householdBilling.updatedAt,
          })
          .from(householdBilling),
        db
          .select({
            householdId: householdEntitlementOverrides.householdId,
            entitlementKey: householdEntitlementOverrides.entitlementKey,
            value: householdEntitlementOverrides.value,
            updatedAt: householdEntitlementOverrides.updatedAt,
          })
          .from(householdEntitlementOverrides),
        db
          .select({
            id: billingDonationEvents.id,
            householdId: billingDonationEvents.householdId,
            userId: billingDonationEvents.userId,
            kind: billingDonationEvents.kind,
            stripeCheckoutSessionId:
              billingDonationEvents.stripeCheckoutSessionId,
            stripePaymentIntentId: billingDonationEvents.stripePaymentIntentId,
            stripeSubscriptionId: billingDonationEvents.stripeSubscriptionId,
            amountCents: billingDonationEvents.amountCents,
            currency: billingDonationEvents.currency,
            status: billingDonationEvents.status,
            createdAt: billingDonationEvents.createdAt,
            completedAt: billingDonationEvents.completedAt,
          })
          .from(billingDonationEvents)
          .where(eq(billingDonationEvents.userId, userId)),
        db
          .select({
            id: billingBtcpayInvoices.id,
            householdId: billingBtcpayInvoices.householdId,
            userId: billingBtcpayInvoices.userId,
            planId: billingBtcpayInvoices.planId,
            kind: billingBtcpayInvoices.kind,
            btcpayInvoiceId: billingBtcpayInvoices.btcpayInvoiceId,
            amountCents: billingBtcpayInvoices.amountCents,
            currency: billingBtcpayInvoices.currency,
            status: billingBtcpayInvoices.status,
            periodDays: billingBtcpayInvoices.periodDays,
            periodStart: billingBtcpayInvoices.periodStart,
            periodEnd: billingBtcpayInvoices.periodEnd,
            createdAt: billingBtcpayInvoices.createdAt,
            updatedAt: billingBtcpayInvoices.updatedAt,
            settledAt: billingBtcpayInvoices.settledAt,
          })
          .from(billingBtcpayInvoices)
          .where(eq(billingBtcpayInvoices.userId, userId)),
        db
          .select({
            id: billingTaxDocuments.id,
            householdId: billingTaxDocuments.householdId,
            kind: billingTaxDocuments.kind,
            number: billingTaxDocuments.number,
            rail: billingTaxDocuments.rail,
            sourceId: billingTaxDocuments.sourceId,
            currency: billingTaxDocuments.currency,
            netCents: billingTaxDocuments.netCents,
            vatCents: billingTaxDocuments.vatCents,
            grossCents: billingTaxDocuments.grossCents,
            vatRateBps: billingTaxDocuments.vatRateBps,
            periodStart: billingTaxDocuments.periodStart,
            periodEnd: billingTaxDocuments.periodEnd,
            evidenceAKind: billingTaxDocuments.evidenceAKind,
            evidenceACountry: billingTaxDocuments.evidenceACountry,
            evidenceBKind: billingTaxDocuments.evidenceBKind,
            evidenceBCountry: billingTaxDocuments.evidenceBCountry,
            relatedDocumentId: billingTaxDocuments.relatedDocumentId,
            stripeCreditNoteId: billingTaxDocuments.stripeCreditNoteId,
            issuedAt: billingTaxDocuments.issuedAt,
          })
          .from(billingTaxDocuments),
        db
          .select()
          .from(userInstruments)
          .where(eq(userInstruments.userId, userId)),
        db
          .select()
          .from(etoroConnectCashAccounts)
          .where(eq(etoroConnectCashAccounts.userId, userId)),
        db
          .select()
          .from(wealthapiConnectCashAccounts)
          .where(eq(wealthapiConnectCashAccounts.userId, userId)),
        db
          .select()
          .from(ibkrConnectCashAccounts)
          .where(eq(ibkrConnectCashAccounts.userId, userId)),
        db
          .select()
          .from(watchlistStockScans)
          .where(eq(watchlistStockScans.userId, userId)),
        db
          .select()
          .from(overviewInsightStates)
          .where(eq(overviewInsightStates.userId, userId)),
        db
          .select()
          .from(aiInsightsCache)
          .where(eq(aiInsightsCache.userId, userId)),
        db
          .select()
          .from(helpArticleVotes)
          .where(eq(helpArticleVotes.userId, userId)),
        db
          .select()
          .from(aisImportWipeBatches)
          .where(eq(aisImportWipeBatches.userId, userId)),
        db
          .select()
          .from(accountMergeBatches)
          .where(eq(accountMergeBatches.userId, userId)),
        db
          .select({
            id: captainSecurityMailSends.id,
            userId: captainSecurityMailSends.userId,
            kind: captainSecurityMailSends.kind,
            sentAt: captainSecurityMailSends.sentAt,
          })
          .from(captainSecurityMailSends)
          .where(eq(captainSecurityMailSends.userId, userId)),
        db
          .select()
          .from(receivableTerms)
          .where(eq(receivableTerms.userId, userId)),
        db
          .select()
          .from(receivableEvents)
          .where(eq(receivableEvents.userId, userId)),
        db
          .select()
          .from(receivableMatchRejects)
          .where(eq(receivableMatchRejects.userId, userId)),
        db
          .select()
          .from(whatsNewDismissals)
          .where(eq(whatsNewDismissals.userId, userId)),
        db.select().from(whatsNewVotes).where(eq(whatsNewVotes.userId, userId)),
        db
          .select()
          .from(tradingviewSignals)
          .where(eq(tradingviewSignals.userId, userId)),
      ]);

      const bookHouseholdId = await getBookHouseholdIdForUser(userId);
      const revealedReceiptLines = await revealRowsBookFields(
        receiptLineRows.map((row) => ({
          ...row,
          householdId: bookHouseholdId,
        })),
        ["title"],
      );
      const revealedContracts = await revealRowsBookFields(
        contractRows.map((row) => ({
          ...row,
          householdId: bookHouseholdId,
        })),
        ["customerNumber", "notes"],
      );
      const revealedStatements = await revealRowsBookFields(
        statementRows.map((row) => ({
          ...row,
          householdId: bookHouseholdId,
        })),
        ["iban"],
      );
      const revealedAis = await revealRowsBookFields(
        aisRows.map((row) => ({
          ...row,
          householdId: bookHouseholdId,
        })),
        ["remoteHolderName"],
      );
      const revealedTerms = await revealRowsBookFields(
        receivableTermRows.map((row) => ({
          ...row,
          householdId: bookHouseholdId,
        })),
        ["matchKey"],
      );

      return {
        exportedAt: new Date().toISOString(),
        userId,
        account: userRows,
        profile: profileRows,
        settings: sanitizeSettingsForExport(settings),
        notificationPrefs: settings.map((row) => ({
          userId: row.userId,
          alertEmail: row.alertEmail,
          bridgeQuietMode: row.bridgeQuietMode,
          locale: row.locale,
          aiAutoInsightsOff: row.aiAutoInsightsOff,
          aiAutoInsightsOffAt: row.aiAutoInsightsOffAt,
          updatedAt: row.updatedAt,
        })),
        accounts: await revealRowsAccountBookFields(accountRows),
        holdings: holdingRows,
        statementSleeves: statementSleeveRows,
        statementMarks: statementMarkRows,
        transactions: transactionRows,
        closedPositionsLegacy: closedRows,
        dividendsLegacy: dividendRows,
        budgetEntries: await revealBudgetEntryNotes(budgetRows),
        savingsGoals: savingsGoalRows,
        savingsGoalAccounts: savingsGoalLinksForExport(
          savingsGoalAccountRows,
          savingsGoalRows,
          new Set(accountRows.map((row) => row.id)),
        ),
        budgetTransactions: omitInjectedHouseholdId(
          await revealBudgetTransactionRows(budgetTxRows),
        ),
        budgetRules: budgetRuleRows,
        aumSnapshots: aumRows,
        yearEndAum: yearEndRows,
        alerts: alertRows,
        watchlist: watchlistRows,
        importJobs: importRows.map(toExportedImportJob),
        aiConversations: aiRows,
        momentumSignals: momentumRows,
        auditLog: toExportedAuditRows(auditRows, userId),
        budgetReceiptMatches: receiptMatchRows,
        budgetReceiptLines: revealedReceiptLines.map(
          ({ householdId: _householdId, ...row }) => row,
        ),
        householdContracts: revealedContracts.map(
          ({ householdId: _householdId, ...row }) => row,
        ),
        accountStatements: revealedStatements.map(
          ({ householdId: _householdId, ...row }) => row,
        ),
        bankAisConnections: revealedAis.map(
          ({ householdId: _householdId, ...row }) => row,
        ),
        etoroConnectConnections: etoroRows,
        wealthapiConnectConnections: wealthapiRows,
        ibkrConnectConnections: ibkrRows,
        btcWatchConnections: btcRows,
        emailConsent: notesConsentRows.map((row) => ({
          id: row.id,
          userId: row.userId,
          channel: row.channel,
          status: row.status,
          consentVersion: row.consentVersion,
          locale: row.locale,
          source: row.source,
          optedInAt: row.optedInAt,
          confirmedAt: row.confirmedAt,
          withdrawnAt: row.withdrawnAt,
          endedAt: row.endedAt,
          promptDismissedAt: row.promptDismissedAt,
          emailAtConsent: row.emailAtConsent,
          checkboxText: row.checkboxText,
          confirmMethod: row.confirmMethod,
          policyVersion: row.policyVersion,
          welcomeSentAt: row.welcomeSentAt,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        })),
        userFeedback: feedbackRows.map(toExportedFeedbackRow),
        signupAttribution: signupAttributionRows,
        sessions: sessionRows.map((row) => ({
          id: row.id,
          userId: row.userId,
          createdAt: row.createdAt,
          lastSeenAt: row.lastSeenAt,
          revokedAt: row.revokedAt,
          deviceLabel: row.deviceLabel,
          country: row.country?.trim() || null,
          city: row.city,
        })),
        households: householdRows.map((row) => ({
          ...row,
          ownerId: row.ownerId === userId ? row.ownerId : "other",
        })),
        householdMembers: memberRows,
        householdInvites: inviteRows.map((row) => ({
          ...row,
          invitedBy: row.invitedBy === userId ? row.invitedBy : "other",
        })),
        householdBilling: billingRows,
        householdEntitlementOverrides: entitlementRows,
        billingDonationEvents: donationRows,
        billingBtcpayInvoices: btcpayRows,
        billingTaxDocuments: taxDocumentRows.map((row) =>
          taxDocumentForExport(row, settings[0]?.locale),
        ),
        userInstruments: instrumentRows,
        etoroConnectCashAccounts: etoroCashRows,
        wealthapiConnectCashAccounts: wealthapiCashRows,
        ibkrConnectCashAccounts: ibkrCashRows,
        watchlistStockScans: scanRows,
        overviewInsightStates: insightStateRows,
        aiInsightsCache: insightCacheRows,
        helpArticleVotes: helpVoteRows,
        aisImportWipeBatches: wipeRows,
        accountMergeBatches: mergeBatchRows,
        securityMailSends: securityMailRows,
        receivableTerms: revealedTerms.map(
          ({ householdId: _householdId, ...row }) => row,
        ),
        receivableEvents: receivableEventRows,
        receivableMatchRejects: receivableRejectRows,
        whatsNewDismissals: whatsNewDismissalRows,
        whatsNewVotes: whatsNewVoteRows,
        tradingviewSignals: tradingViewSignalRows.map(
          ({ tokenId: _tokenId, ...row }) => row,
        ),
      };
    }),
    withServiceDb((db) =>
      db
        .select({
          enabledAt: captainTotp.enabledAt,
          createdAt: captainTotp.createdAt,
        })
        .from(captainTotp)
        .where(eq(captainTotp.userId, userId))
        .limit(1),
    ),
    // Label and dates only. The keys mean nothing outside this server.
    withServiceDb((db) =>
      db
        .select({
          name: captainPasskeys.name,
          createdAt: captainPasskeys.createdAt,
          lastUsedAt: captainPasskeys.lastUsedAt,
        })
        .from(captainPasskeys)
        .where(eq(captainPasskeys.userId, userId)),
    ),
  ]);

  return omitExportSecrets({
    ...payload,
    twoFactor: toExportedTwoFactor(totpRows[0] ?? null),
    passkeys: passkeyRows,
  });
}
