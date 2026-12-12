import { describeWithTestDatabase } from "@tests/helpers/test-database";

const run = `enq_${Date.now().toString(36)}`;

describeWithTestDatabase("enquiry capture (real database)", () => {
  const orgIds: string[] = [];

  async function seedBusiness(label: string, whatsapp: string | null) {
    const { prisma } = await import("@/lib/prisma");
    const org = await prisma.organization.create({
      data: {
        name: `${run}-${label}`,
        businesses: {
          create: {
            name: `${run}-${label}`,
            category: "Salon",
            type: "STOREFRONT",
            services: {
              create: [
                { name: "Haircut", sortOrder: 0 },
                { name: "Color", sortOrder: 1 },
              ],
            },
            locations: {
              create: {
                isPrimary: true,
                city: "Pune",
                phone: "+919876543210",
                whatsapp,
              },
            },
          },
        },
      },
      select: { id: true, businesses: { select: { id: true } } },
    });
    orgIds.push(org.id);
    return org.businesses[0].id;
  }

  afterAll(async () => {
    const { prisma } = await import("@/lib/prisma");
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
    await prisma.$disconnect();
  });

  it("enables a public page, creates a lead once per phone/day, and scopes status", async () => {
    const {
      enableEnquiryLink,
      loadPublicEnquiryPage,
      createLead,
      setLeadStatus,
      listLeads,
      disableEnquiryLink,
    } = await import("@/server/enquiries/store");
    const { prisma } = await import("@/lib/prisma");

    const mine = await seedBusiness("mine", "+919811122233");
    const theirs = await seedBusiness("theirs", "+919811122244");

    const link = await enableEnquiryLink(mine);
    expect(link.enabled).toBe(true);
    expect(link.publicUrl).toContain("/c/");

    const page = await loadPublicEnquiryPage(link.token);
    expect(page?.businessName).toContain("mine");
    expect(page?.services).toEqual(["Haircut", "Color"]);
    expect(page?.whatsappUrl).toContain("wa.me/919811122233");

    const first = await createLead({
      token: link.token,
      name: "Priya",
      phone: "+919900011122",
      message: "Need a haircut",
      serviceName: "Haircut",
      consentAt: new Date(),
    });
    expect(first).toEqual({ ok: true, leadId: expect.any(String), created: true });

    const again = await createLead({
      token: link.token,
      name: "Priya",
      phone: "+919900011122",
      message: "Again",
      serviceName: null,
      consentAt: new Date(),
    });
    expect(again.ok).toBe(true);
    if (again.ok) {
      expect(again.created).toBe(false);
      expect(again.leadId).toBe(first.ok ? first.leadId : "");
    }

    const count = await prisma.lead.count({ where: { businessId: mine } });
    expect(count).toBe(1);
    // The second same-day message is merged, not lost.
    const merged = await prisma.lead.findUnique({
      where: { id: first.ok ? first.leadId : "" },
      select: { message: true },
    });
    expect(merged?.message).toContain("Need a haircut");
    expect(merged?.message).toContain("Again");

    // Tenant scope: cannot mark a foreign lead.
    if (first.ok) {
      const foreign = await setLeadStatus(theirs, first.leadId, "CONTACTED");
      expect(foreign).toBe(false);
      const owned = await setLeadStatus(mine, first.leadId, "CONTACTED");
      expect(owned).toBe(true);
    }

    const inbox = await listLeads(mine);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]?.status).toBe("CONTACTED");

    await disableEnquiryLink(mine);
    expect(await loadPublicEnquiryPage(link.token)).toBeNull();
  });

  it("counts WhatsApp clicks without creating a lead", async () => {
    const {
      enableEnquiryLink,
      loadEnquiryWhatsAppTarget,
      recordWhatsAppClick,
      loadEnquiryReportStats,
    } = await import("@/server/enquiries/store");
    const { prisma } = await import("@/lib/prisma");

    const businessId = await seedBusiness("wa", "+919833344455");
    const link = await enableEnquiryLink(businessId);
    const target = await loadEnquiryWhatsAppTarget(link.token);
    expect(target?.whatsappUrl).toContain("wa.me/919833344455");

    await recordWhatsAppClick(businessId);
    await recordWhatsAppClick(businessId);

    const leads = await prisma.lead.count({ where: { businessId } });
    expect(leads).toBe(0);

    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const stats = await loadEnquiryReportStats(businessId, since);
    expect(stats.whatsappClicks).toBe(2);
    expect(stats.byStatus).toHaveLength(0);
  });

  it("rejects an unknown service and prunes old leads", async () => {
    const {
      enableEnquiryLink,
      createLead,
      pruneOldLeads,
      LEAD_RETENTION_DAYS,
    } = await import("@/server/enquiries/store");
    const { prisma } = await import("@/lib/prisma");

    const businessId = await seedBusiness("prune", null);
    const link = await enableEnquiryLink(businessId);

    const bad = await createLead({
      token: link.token,
      name: "Asha",
      phone: "+919700011122",
      message: null,
      serviceName: "Not on the list",
      consentAt: new Date(),
    });
    expect(bad).toEqual({ ok: false, reason: "invalid_service" });

    const ancient = new Date(
      Date.now() - (LEAD_RETENTION_DAYS + 30) * 24 * 60 * 60 * 1000
    );
    await prisma.lead.create({
      data: {
        businessId,
        name: "Old",
        phone: "+919700022233",
        consentAt: ancient,
        dedupeKey: `${businessId}:+919700022233:old`,
        status: "NEW",
        createdAt: ancient,
      },
    });
    const removed = await pruneOldLeads(businessId);
    expect(removed).toBeGreaterThanOrEqual(1);
    expect(await prisma.lead.count({ where: { businessId } })).toBe(0);
  });
});
