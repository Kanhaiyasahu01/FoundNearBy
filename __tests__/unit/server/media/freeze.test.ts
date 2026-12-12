import { freezeMediaCreate } from "@/server/media/freeze";

const NOW = new Date("2026-11-24T05:00:00.000Z");
const url = "https://res.example.com/photo1.jpg";

describe("freezeMediaCreate: what the owner approved is what is sent", () => {
  it("keeps the category the owner chose (it used to be lost, so every photo went as 'Other')", () => {
    const frozen = freezeMediaCreate({ mediaFormat: "PHOTO", sourceUrl: url, category: "EXTERIOR" }, null, NOW);
    expect(frozen.ok && frozen.approved.category).toBe("EXTERIOR");
  });

  it("keeps the schedule and the batch, and runs at that time when it is in the future", () => {
    const frozen = freezeMediaCreate(
      { mediaFormat: "PHOTO", sourceUrl: url, category: "INTERIOR", scheduledFor: "2026-11-26T04:30:00.000Z", batchId: "batch1" },
      null,
      NOW
    );
    expect(frozen.ok).toBe(true);
    if (!frozen.ok) return;
    expect(frozen.approved.scheduledFor).toBe("2026-11-26T04:30:00.000Z");
    expect(frozen.approved.batchId).toBe("batch1");
    expect(frozen.runAt?.toISOString()).toBe("2026-11-26T04:30:00.000Z");
  });

  it("sends a photo whose time has passed now instead of losing it", () => {
    const frozen = freezeMediaCreate({ mediaFormat: "PHOTO", sourceUrl: url, scheduledFor: "2026-11-20T04:30:00.000Z" }, null, NOW);
    expect(frozen.ok && frozen.runAt).toBeNull();
  });

  it("gives a cover photo no caption, and lets only the photo link be edited", () => {
    const cover = freezeMediaCreate({ mediaFormat: "PHOTO", sourceUrl: url, category: "COVER", description: "Our shop" }, null, NOW);
    expect(cover.ok && cover.approved.description).toBeNull();
    const edited = freezeMediaCreate({ mediaFormat: "PHOTO", sourceUrl: url, category: "TEAMS", description: "Our team" }, " https://res.example.com/other.jpg ", NOW);
    expect(edited.ok && edited.approved.sourceUrl).toBe("https://res.example.com/other.jpg");
    expect(edited.ok && edited.approved.description).toBe("Our team");
  });

  it("refuses a photo with no link", () => {
    expect(freezeMediaCreate({ mediaFormat: "PHOTO" }, null, NOW).ok).toBe(false);
  });

  it("refuses an unreadable proposal or a link that is not https", () => {
    expect(freezeMediaCreate({ nonsense: true }, null, NOW).ok).toBe(false);
    expect(freezeMediaCreate({ mediaFormat: "PHOTO", sourceUrl: url }, "http://insecure.example/p.jpg", NOW).ok).toBe(false);
  });
});
