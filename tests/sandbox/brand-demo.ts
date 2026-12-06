import { auth } from "@/lib/auth";
import { db } from "@/lib/prisma";
import type { ChannelPlatform } from "../../generated/prisma/enums";
import type { FakeStripeClient } from "../fakes";

const inOrder = async <T>(tasks: (() => Promise<T>)[]): Promise<T[]> => {
  const results: T[] = [];
  for (const task of tasks) results.push(await task());
  return results;
};

export const BRAND_DEMO_EMAIL = "maya@vectorbase.dev";
export const BRAND_DEMO_PASSWORD = "HelloWorld123!";

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDayOffset(baseUtcMidnight: Date, days: number): Date {
  return new Date(baseUtcMidnight.getTime() + days * DAY_MS);
}

async function createCreatorWithChannels(
  name: string,
  slug: string,
  channels: { platform: ChannelPlatform; handle: string }[],
) {
  const org = await db.organization.create({
    data: { name, slug, createdAt: new Date() },
  });
  const creator = await db.creator.create({
    data: {
      organizationId: org.id,
      currency: "EUR",
      taxCountry: "DE",
      taxIdTypes: ["eu_vat"],
      selfBillingAgreedAt: new Date(),
      channels: {
        create: channels.map((c) => ({
          platform: c.platform,
          handle: c.handle,
        })),
      },
    },
    include: { channels: true },
  });
  return {
    creatorId: creator.id,
    channelsByPlatform: new Map(
      creator.channels.map((c) => [c.platform, c.id]),
    ),
  };
}

function buildDailyClickSeries(
  startDay: Date,
  endDay: Date,
  firstClickDay: Date,
  weights: number[],
  totalFilteredClicks: number,
) {
  const days: Date[] = [];
  for (
    let ms = Math.max(startDay.getTime(), firstClickDay.getTime());
    ms <= endDay.getTime();
    ms += DAY_MS
  ) {
    days.push(new Date(ms));
  }
  if (days.length === 0) return [];

  const slicedWeights = days.map((_, i) => weights[i] ?? Math.max(1, 3 - i));
  const weightSum = slicedWeights.reduce((sum, w) => sum + w, 0);
  const raw = slicedWeights.map((w) =>
    Math.floor((totalFilteredClicks * w) / weightSum),
  );
  let remainder = totalFilteredClicks - raw.reduce((sum, v) => sum + v, 0);
  for (let i = 0; i < raw.length && remainder > 0; i += 1) {
    raw[i] += 1;
    remainder -= 1;
  }

  return days
    .map((day, index) => ({
      day,
      filteredClickCount: raw[index],
      clickCount: raw[index] + Math.max(1, Math.round(raw[index] * 0.04)),
    }))
    .filter((entry) => entry.filteredClickCount > 0);
}

export interface SeededBrandDemo {
  brandId: string;
  organizationId: string;
  launchCampaignId: string;
  tutorialCampaignId: string;
}

export async function seedBrandDemo(
  stripe: FakeStripeClient,
): Promise<SeededBrandDemo> {
  const now = new Date();
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );

  const customerId = await stripe.seedCustomer({
    name: "Vectorbase",
    email: "billing@vectorbase.dev",
  });

  const org = await db.organization.create({
    data: {
      name: "Vectorbase",
      slug: "vectorbase",
      createdAt: utcDayOffset(todayUtc, -240),
    },
  });

  const brand = await db.brand.create({
    data: {
      organizationId: org.id,
      stripeCustomerId: customerId,
      billingEmail: "billing@vectorbase.dev",
      billingAddress: {
        line1: "Torstrasse 140",
        city: "Berlin",
        postalCode: "10119",
        country: "DE",
      },
      taxId: "DE314159265",
      taxIdType: "eu_vat",
      currency: "EUR",
      paymentTerms: 30,
    },
  });

  const maya = await auth.api.createUser({
    body: {
      name: "Maya Hoffmann",
      email: BRAND_DEMO_EMAIL,
      password: BRAND_DEMO_PASSWORD,
      role: "user",
    },
  });
  await db.user.update({
    where: { id: maya.user.id },
    data: { emailVerified: true },
  });
  await db.member.create({
    data: {
      organizationId: org.id,
      userId: maya.user.id,
      role: "owner",
      createdAt: utcDayOffset(todayUtc, -240),
    },
  });

  const tobias = await auth.api.createUser({
    body: {
      name: "Tobias Brandt",
      email: "tobias@vectorbase.dev",
      password: BRAND_DEMO_PASSWORD,
      role: "user",
    },
  });
  await db.user.update({
    where: { id: tobias.user.id },
    data: { emailVerified: true },
  });
  await db.member.create({
    data: {
      organizationId: org.id,
      userId: tobias.user.id,
      role: "member",
      createdAt: utcDayOffset(todayUtc, -90),
    },
  });

  const lena = await db.user.create({
    data: {
      name: "",
      email: "lena@vectorbase.dev",
      emailVerified: true,
      role: "user",
    },
  });
  await db.member.create({
    data: {
      organizationId: org.id,
      userId: lena.id,
      role: "member",
      createdAt: utcDayOffset(todayUtc, -2),
    },
  });

  const [priya, jonas, elena, sofia, marcus, daniel, hana, luca] =
    await inOrder([
      () =>
        createCreatorWithChannels("Priya Raman", "priya-raman", [
          { platform: "youtube", handle: "@priyaraman" },
          { platform: "linkedin", handle: "priya-raman" },
        ]),
      () =>
        createCreatorWithChannels("Jonas Weber", "jonas-weber", [
          { platform: "substack", handle: "jonasweber" },
        ]),
      () =>
        createCreatorWithChannels("Elena Costa", "elena-costa", [
          { platform: "linkedin", handle: "elena-costa" },
        ]),
      () =>
        createCreatorWithChannels("Sofia Lind", "sofia-lind", [
          { platform: "youtube", handle: "@sofialind" },
        ]),
      () =>
        createCreatorWithChannels("Marcus Lee", "marcus-lee", [
          { platform: "youtube", handle: "@marcuslee" },
        ]),
      () =>
        createCreatorWithChannels("Daniel Okafor", "daniel-okafor", [
          { platform: "youtube", handle: "@danielokafor" },
        ]),
      () =>
        createCreatorWithChannels("Hana Sato", "hana-sato", [
          { platform: "youtube", handle: "@hanasato" },
        ]),
      () =>
        createCreatorWithChannels("Luca Moretti", "luca-moretti", [
          { platform: "linkedin", handle: "luca-moretti" },
        ]),
    ]);

  const launchActivated = utcDayOffset(todayUtc, -18);
  const launchTarget = utcDayOffset(todayUtc, -15);

  const launchCampaign = await db.campaign.create({
    data: {
      name: "Vectorbase 2.0 launch",
      status: "active",
      currency: "EUR",
      brandId: brand.id,
      activatedAt: launchActivated,
      targetDate: launchTarget,
      platformFeeAmount: 250_000,
    },
  });

  const launchSpecs = [
    {
      creator: priya,
      platform: "youtube" as ChannelPlatform,
      amount: 400_000,
      description:
        "Deep-dive walkthrough of Vectorbase 2.0 hybrid indexing and benchmark results.",
      publishedAt: utcDayOffset(todayUtc, -15),
      publishedUrl: "https://www.youtube.com/watch?v=vb2-priya-yt",
      deadline: utcDayOffset(todayUtc, -14),
      slug: "vb2priya1",
      destinationUrl: "https://vectorbase.dev/launch?ref=priya-yt",
      filteredClicks: 1284,
      weights: [38, 22, 13, 10, 8, 7, 6, 5, 5, 4, 4, 3, 3, 2, 2, 2],
    },
    {
      creator: jonas,
      platform: "substack" as ChannelPlatform,
      amount: 300_000,
      description:
        "Architecture breakdown in The Data Stack newsletter covering quantization in 2.0.",
      publishedAt: utcDayOffset(todayUtc, -12),
      publishedUrl: "https://jonasweber.substack.com/p/vectorbase-2-indexing",
      deadline: utcDayOffset(todayUtc, -10),
      slug: "vb2jonas1",
      destinationUrl: "https://vectorbase.dev/launch?ref=jonas-sub",
      filteredClicks: 846,
      weights: [28, 16, 10, 8, 7, 5, 5, 4, 4, 3, 3, 2, 2],
    },
    {
      creator: priya,
      platform: "linkedin" as ChannelPlatform,
      amount: 200_000,
      description:
        "Short LinkedIn carousel highlighting the 4x latency drop in Vectorbase 2.0.",
      publishedAt: utcDayOffset(todayUtc, -8),
      publishedUrl: "https://www.linkedin.com/posts/priya-raman-vectorbase-2",
      deadline: utcDayOffset(todayUtc, -7),
      slug: "vb2priya2",
      destinationUrl: "https://vectorbase.dev/launch?ref=priya-li",
      filteredClicks: 312,
      weights: [18, 11, 7, 6, 5, 4, 4, 3, 2],
    },
    {
      creator: elena,
      platform: "linkedin" as ChannelPlatform,
      amount: 200_000,
      description:
        "LinkedIn post sharing migration notes from pgvector to Vectorbase 2.0.",
      publishedAt: utcDayOffset(todayUtc, -6),
      publishedUrl: "https://www.linkedin.com/posts/elena-costa-vectorbase-2",
      deadline: utcDayOffset(todayUtc, -5),
      slug: null,
      destinationUrl: null,
      filteredClicks: 0,
      weights: [],
    },
    {
      creator: sofia,
      platform: "youtube" as ChannelPlatform,
      amount: 300_000,
      description:
        "Live coding demo building a semantic code search engine on Vectorbase 2.0.",
      publishedAt: utcDayOffset(todayUtc, -3),
      publishedUrl: "https://www.youtube.com/watch?v=vb2-sofia-yt",
      deadline: utcDayOffset(todayUtc, -2),
      slug: "vb2sofia1",
      destinationUrl: "https://vectorbase.dev/launch?ref=sofia-yt",
      filteredClicks: 530,
      weights: [30, 18, 11, 8],
    },
    {
      creator: marcus,
      platform: "youtube" as ChannelPlatform,
      amount: 200_000,
      description:
        "Production deployment guide for multi-tenant RAG with Vectorbase 2.0.",
      publishedAt: null,
      publishedUrl: null,
      deadline: utcDayOffset(todayUtc, 10),
      slug: null,
      destinationUrl: null,
      filteredClicks: 0,
      weights: [],
    },
  ];

  for (const spec of launchSpecs) {
    const lineItem = await db.campaignLineItem.create({
      data: {
        campaignId: launchCampaign.id,
        creatorId: spec.creator.creatorId,
        description: spec.description,
        amount: spec.amount,
      },
    });
    const deliverable = await db.deliverable.create({
      data: {
        lineItemId: lineItem.id,
        description: spec.description,
        status: spec.publishedUrl ? "approved" : "pending",
        approvedAt: spec.publishedAt,
        publishedUrl: spec.publishedUrl,
        publishedAt: spec.publishedAt,
        deadline: spec.deadline,
        channelId: spec.creator.channelsByPlatform.get(spec.platform) ?? null,
      },
    });
    if (spec.slug && spec.destinationUrl && spec.publishedAt) {
      const dailySeries = buildDailyClickSeries(
        launchActivated,
        todayUtc,
        spec.publishedAt,
        spec.weights,
        spec.filteredClicks,
      );
      const rawTotal = dailySeries.reduce((s, d) => s + d.clickCount, 0);
      await db.trackedLink.create({
        data: {
          deliverableId: deliverable.id,
          slug: spec.slug,
          destinationUrl: spec.destinationUrl,
          filteredClickCount: spec.filteredClicks,
          clickCount: rawTotal,
          dailyClicks: {
            create: dailySeries,
          },
        },
      });
    }
  }

  const tutorialTarget = utcDayOffset(todayUtc, -1);

  const tutorialCampaign = await db.campaign.create({
    data: {
      name: "Agents SDK tutorial series",
      status: "active",
      currency: "EUR",
      brandId: brand.id,
      activatedAt: utcDayOffset(todayUtc, -2),
      targetDate: tutorialTarget,
      platformFeeAmount: 100_000,
    },
  });

  const tutorialSpecs = [
    {
      creator: daniel,
      platform: "youtube" as ChannelPlatform,
      description: "Episode 1: Tool-calling memory with Vectorbase Agents SDK.",
      publishedAt: tutorialTarget,
      publishedUrl: "https://www.youtube.com/watch?v=vb-agents-daniel",
      deadline: utcDayOffset(todayUtc, 2),
      slug: "vbagent1",
      destinationUrl: "https://vectorbase.dev/agents-sdk?ref=daniel",
    },
    {
      creator: hana,
      platform: "youtube" as ChannelPlatform,
      description: "Episode 2: Long-horizon agent state and retrieval.",
      publishedAt: null,
      publishedUrl: null,
      deadline: utcDayOffset(todayUtc, -1),
      slug: null,
      destinationUrl: null,
    },
    {
      creator: luca,
      platform: "linkedin" as ChannelPlatform,
      description: "Episode 3: Agent evaluation benchmarks write-up.",
      publishedAt: null,
      publishedUrl: null,
      deadline: utcDayOffset(todayUtc, 14),
      slug: null,
      destinationUrl: null,
    },
  ];

  for (const spec of tutorialSpecs) {
    const lineItem = await db.campaignLineItem.create({
      data: {
        campaignId: tutorialCampaign.id,
        creatorId: spec.creator.creatorId,
        description: spec.description,
        amount: 200_000,
      },
    });
    const deliverable = await db.deliverable.create({
      data: {
        lineItemId: lineItem.id,
        description: spec.description,
        status: spec.publishedUrl ? "approved" : "pending",
        approvedAt: spec.publishedAt,
        publishedUrl: spec.publishedUrl,
        publishedAt: spec.publishedAt,
        deadline: spec.deadline,
        channelId: spec.creator.channelsByPlatform.get(spec.platform) ?? null,
      },
    });
    if (spec.slug && spec.destinationUrl && spec.publishedAt) {
      await db.trackedLink.create({
        data: {
          deliverableId: deliverable.id,
          slug: spec.slug,
          destinationUrl: spec.destinationUrl,
          filteredClickCount: 11,
          clickCount: 12,
          dailyClicks: {
            create: [
              { day: tutorialTarget, filteredClickCount: 8, clickCount: 9 },
              { day: todayUtc, filteredClickCount: 3, clickCount: 3 },
            ],
          },
        },
      });
    }
  }

  const [webinarCampaign, betaCampaign, springCampaign] = await inOrder([
    () =>
      db.campaign.create({
        data: {
          name: "Vector search webinar",
          status: "completed",
          currency: "EUR",
          brandId: brand.id,
          activatedAt: utcDayOffset(todayUtc, -90),
          completedAt: utcDayOffset(todayUtc, -55),
          targetDate: utcDayOffset(todayUtc, -90),
        },
      }),
    () =>
      db.campaign.create({
        data: {
          name: "Vectorbase Cloud beta",
          status: "completed",
          currency: "EUR",
          brandId: brand.id,
          activatedAt: utcDayOffset(todayUtc, -165),
          completedAt: utcDayOffset(todayUtc, -130),
          targetDate: utcDayOffset(todayUtc, -165),
        },
      }),
    () =>
      db.campaign.create({
        data: {
          name: "Spring newsletter placements",
          status: "completed",
          currency: "EUR",
          brandId: brand.id,
          activatedAt: utcDayOffset(todayUtc, -215),
          completedAt: utcDayOffset(todayUtc, -180),
          targetDate: utcDayOffset(todayUtc, -215),
        },
      }),
  ]);

  // Invoices: 1 open & overdue, 2 paid, 1 uncollectible
  const [inOpen, inPaid1, inPaid2, inUncollectible] = await inOrder([
    () =>
      stripe.seedInvoice({
        customer: customerId,
        amountCents: 1_850_000,
        currency: "eur",
        status: "open",
        description: "Vectorbase 2.0 launch",
      }),
    () =>
      stripe.seedInvoice({
        customer: customerId,
        amountCents: 640_000,
        currency: "eur",
        status: "paid",
        description: "Vector search webinar",
      }),
    () =>
      stripe.seedInvoice({
        customer: customerId,
        amountCents: 1_200_000,
        currency: "eur",
        status: "paid",
        description: "Vectorbase Cloud beta",
      }),
    () =>
      stripe.seedInvoice({
        customer: customerId,
        amountCents: 275_000,
        currency: "eur",
        status: "open",
        description: "Spring newsletter placements",
      }),
  ]);

  await inOrder([
    () =>
      db.invoice.create({
        data: {
          stripeInvoiceId: inOpen,
          brandId: brand.id,
          campaignId: launchCampaign.id,
          currency: "EUR",
          stripeInvoiceNumber: "EF-0042",
          stripeInvoiceStatus: "open",
          stripeInvoiceAmountDue: 1_850_000,
          stripeInvoiceAmountPaid: 0,
          stripeInvoiceCurrency: "eur",
          stripeInvoiceFinalizedAt: utcDayOffset(todayUtc, -18),
          stripeInvoiceDueDate: utcDayOffset(todayUtc, -4),
          stripeInvoiceHostedUrl: `https://fake.stripe.local/invoices/${inOpen}`,
          stripeInvoicePdf: `https://fake.stripe.local/invoices/${inOpen}.pdf`,
          stripeInvoiceDescription: "Vectorbase 2.0 launch",
        },
      }),
    () =>
      db.invoice.create({
        data: {
          stripeInvoiceId: inPaid1,
          brandId: brand.id,
          campaignId: webinarCampaign.id,
          currency: "EUR",
          stripeInvoiceNumber: "EF-0031",
          stripeInvoiceStatus: "paid",
          stripeInvoiceAmountDue: 640_000,
          stripeInvoiceAmountPaid: 640_000,
          stripeInvoiceCurrency: "eur",
          stripeInvoiceFinalizedAt: utcDayOffset(todayUtc, -85),
          stripeInvoiceDueDate: utcDayOffset(todayUtc, -55),
          stripeInvoicePaidAt: utcDayOffset(todayUtc, -60),
          stripeInvoiceHostedUrl: `https://fake.stripe.local/invoices/${inPaid1}`,
          stripeInvoicePdf: `https://fake.stripe.local/invoices/${inPaid1}.pdf`,
          stripeInvoiceDescription: "Vector search webinar",
        },
      }),
    () =>
      db.invoice.create({
        data: {
          stripeInvoiceId: inPaid2,
          brandId: brand.id,
          campaignId: betaCampaign.id,
          currency: "EUR",
          stripeInvoiceNumber: "EF-0024",
          stripeInvoiceStatus: "paid",
          stripeInvoiceAmountDue: 1_200_000,
          stripeInvoiceAmountPaid: 1_200_000,
          stripeInvoiceCurrency: "eur",
          stripeInvoiceFinalizedAt: utcDayOffset(todayUtc, -162),
          stripeInvoiceDueDate: utcDayOffset(todayUtc, -132),
          stripeInvoicePaidAt: utcDayOffset(todayUtc, -135),
          stripeInvoiceHostedUrl: `https://fake.stripe.local/invoices/${inPaid2}`,
          stripeInvoicePdf: `https://fake.stripe.local/invoices/${inPaid2}.pdf`,
          stripeInvoiceDescription: "Vectorbase Cloud beta",
        },
      }),
    () =>
      db.invoice.create({
        data: {
          stripeInvoiceId: inUncollectible,
          brandId: brand.id,
          campaignId: springCampaign.id,
          currency: "EUR",
          stripeInvoiceNumber: "EF-0019",
          stripeInvoiceStatus: "uncollectible",
          stripeInvoiceAmountDue: 275_000,
          stripeInvoiceAmountPaid: 0,
          stripeInvoiceCurrency: "eur",
          stripeInvoiceFinalizedAt: utcDayOffset(todayUtc, -211),
          stripeInvoiceDueDate: utcDayOffset(todayUtc, -181),
          stripeInvoiceHostedUrl: `https://fake.stripe.local/invoices/${inUncollectible}`,
          stripeInvoicePdf: `https://fake.stripe.local/invoices/${inUncollectible}.pdf`,
          stripeInvoiceDescription: "Spring newsletter placements",
        },
      }),
  ]);

  return {
    brandId: brand.id,
    organizationId: org.id,
    launchCampaignId: launchCampaign.id,
    tutorialCampaignId: tutorialCampaign.id,
  };
}
