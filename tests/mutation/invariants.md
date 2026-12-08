# Undetected mutants that touch the money invariants

From the baseline in this directory. `survivors.txt` lists every undetected mutant. Only Vitest ran, so the Playwright suite may still catch one of these.

## A payout cannot be transferred twice

#868

```
Survived src/features/payouts/stripe.ts:29:15 ObjectLiteral: { campaign_id: campaignId, payout_id: payoutId, } => {}
Survived src/features/payouts/stripe.ts:34:7 ConditionalExpression: sourceTransactionId => true
Survived src/features/payouts/stripe.ts:34:7 ConditionalExpression: sourceTransactionId => false
NoCoverage src/features/payouts/stripe.ts:34:28 BlockStatement: { params.source_transaction = sourceTransactionId; } => {}
Survived src/features/payouts/release-payout.ts:377:7 LogicalOperator: !sourceTransactionId || sourceAmountCents == null => !sourceTransactionId && sourceAmountCents == null
Survived src/features/payouts/release-payout.ts:377:31 ConditionalExpression: sourceAmountCents == null => false
```

#869

```
Survived src/features/payouts/record-transfer.ts:48:7 ConditionalExpression: !recorded => false
Survived src/features/payouts/record-transfer.ts:48:18 BlockStatement: { throw new Error( `Transfer ${transfer.id} is already linked to another payo... => {}
```

## A campaign gets one brand invoice

#870

```
Survived src/features/campaigns/actions/admin-campaign.ts:82:7 LogicalOperator: live && stripeInvoice => live || stripeInvoice
Survived src/features/campaigns/actions/admin-campaign.ts:83:9 ConditionalExpression: stripeInvoice.status === "open" => true
NoCoverage src/features/campaigns/actions/admin-campaign.ts:90:12 BlockStatement: { throw new Error( `Invoice is ${stripeInvoice.status} and cannot be voided`,... => {}
```

## A Stripe failure leaves the database unchanged

#870, the same mutants as above

## An invoice cannot be voided after a payout transfer

No gap. No undetected mutant changes the void guard.

## A transfer never exceeds the creator's net share of the received amount

#871

```
Survived src/features/payouts/settlement.ts:146:9 ConditionalExpression: charge && isCardPayment(charge) => true
Survived src/features/payouts/settlement.ts:146:9 LogicalOperator: charge && isCardPayment(charge) => charge || isCardPayment(charge)
Survived src/features/payouts/settlement.ts:219:10 ConditionalExpression: type === "card" || type === "card_present" => true
NoCoverage src/features/payouts/settlement.ts:219:29 ConditionalExpression: type === "card_present" => false
NoCoverage src/features/payouts/settlement.ts:219:29 EqualityOperator: type === "card_present" => type !== "card_present"
Survived src/features/payouts/settlement.ts:247:5 LogicalOperator: entries.find((e) => e.is_default && e.status !== "canceled") ?? entries.find(... => (entries.find(e => e.is_default && e.status !== "canceled") ?? entries.find(e...
Survived src/features/payouts/settlement.ts:247:5 LogicalOperator: entries.find((e) => e.is_default && e.status !== "canceled") ?? entries.find(... => entries.find(e => e.is_default && e.status !== "canceled") && entries.find(e ...
Survived src/features/payouts/settlement.ts:247:18 ArrowFunction: (e) => e.is_default && e.status !== "canceled" => () => undefined
Survived src/features/payouts/settlement.ts:247:25 ConditionalExpression: e.is_default && e.status !== "canceled" => true
Survived src/features/payouts/settlement.ts:247:25 LogicalOperator: e.is_default && e.status !== "canceled" => e.is_default || e.status !== "canceled"
Survived src/features/payouts/settlement.ts:247:25 ConditionalExpression: e.is_default && e.status !== "canceled" => false
Survived src/features/payouts/settlement.ts:247:41 EqualityOperator: e.status !== "canceled" => e.status === "canceled"
Survived src/features/payouts/settlement.ts:247:41 ConditionalExpression: e.status !== "canceled" => true
NoCoverage src/features/payouts/settlement.ts:248:18 ArrowFunction: (e) => e.status !== "canceled" => () => undefined
NoCoverage src/features/payouts/settlement.ts:248:25 ConditionalExpression: e.status !== "canceled" => true
NoCoverage src/features/payouts/settlement.ts:248:25 ConditionalExpression: e.status !== "canceled" => false
NoCoverage src/features/payouts/settlement.ts:248:25 EqualityOperator: e.status !== "canceled" => e.status === "canceled"
Survived src/features/payouts/release-payout.ts:315:25 ConditionalExpression: payout.currency || payout.campaign.currency || "EUR" => true
Survived src/features/payouts/release-payout.ts:315:25 ConditionalExpression: payout.currency || payout.campaign.currency || "EUR" => false
Survived src/features/payouts/release-payout.ts:315:25 LogicalOperator: payout.currency || payout.campaign.currency || "EUR" => (payout.currency || payout.campaign.currency) && "EUR"
Survived src/features/payouts/release-payout.ts:315:25 LogicalOperator: payout.currency || payout.campaign.currency => payout.currency && payout.campaign.currency
Survived src/features/payouts/release-payout.ts:315:25 ConditionalExpression: payout.currency || payout.campaign.currency => false
```

## A replayed webhook changes nothing

No gap. The undetected mutants in the webhook modules change log context, or a fallback that gives the same result.

## A non-admin cannot run an admin money action

No gap found, but mutation testing does not measure this one: no mutator changes which action client a file mounts on, and the guards are outside the default set. `src/features/action-clients.test.ts` pins the clients.

## Money is stored as integer cents

#872

```
Survived src/features/payouts/settlement-math.ts:28:5 LogicalOperator: receivedCents < 0 || invoiceTotalExcludingTaxCents < 0 => receivedCents < 0 && invoiceTotalExcludingTaxCents < 0
Survived src/features/payouts/settlement-math.ts:28:5 ConditionalExpression: receivedCents < 0 || invoiceTotalExcludingTaxCents < 0 => false
Survived src/features/payouts/settlement-math.ts:28:5 ConditionalExpression: receivedCents < 0 => false
Survived src/features/payouts/settlement-math.ts:28:5 EqualityOperator: receivedCents < 0 => receivedCents <= 0
Survived src/features/payouts/settlement-math.ts:29:5 EqualityOperator: invoiceTotalExcludingTaxCents < 0 => invoiceTotalExcludingTaxCents <= 0
Survived src/features/payouts/settlement-math.ts:29:5 ConditionalExpression: invoiceTotalExcludingTaxCents < 0 => false
Survived src/features/payouts/settlement-math.ts:56:5 LogicalOperator: !Number.isSafeInteger(receivedCents) || !Number.isSafeInteger(brandInvoiceTot... => (!Number.isSafeInteger(receivedCents) || !Number.isSafeInteger(brandInvoiceTo...
Survived src/features/payouts/settlement-math.ts:56:5 LogicalOperator: !Number.isSafeInteger(receivedCents) || !Number.isSafeInteger(brandInvoiceTot... => !Number.isSafeInteger(receivedCents) && !Number.isSafeInteger(brandInvoiceTot...
Survived src/features/payouts/settlement-math.ts:56:5 ConditionalExpression: !Number.isSafeInteger(receivedCents) || !Number.isSafeInteger(brandInvoiceTot... => false
Survived src/features/payouts/settlement-math.ts:56:5 ConditionalExpression: !Number.isSafeInteger(receivedCents) || !Number.isSafeInteger(brandInvoiceTot... => false
Survived src/features/payouts/settlement-math.ts:59:5 BlockStatement: { throw new Error("proportionalSplit: amounts must be integer cents"); } => {}
Survived src/features/payouts/settlement-math.ts:62:7 ConditionalExpression: brandInvoiceTotalCents <= 0 => false
Survived src/features/payouts/settlement-math.ts:62:7 EqualityOperator: brandInvoiceTotalCents <= 0 => brandInvoiceTotalCents < 0
Survived src/features/payouts/settlement-math.ts:62:36 BlockStatement: { throw new Error( `proportionalSplit: brandInvoiceTotalCents must be > 0, go... => {}
Survived src/features/payouts/settlement-math.ts:67:39 ConditionalExpression: receivedCents < 0 => false
```
