import { describeGoogleSuggestions, fieldLabel } from "@/server/improvements/suggestions-model";
import { googleAddedServices } from "@/server/channels/gbp/wire/map";

describe("describeGoogleSuggestions: what Google suggests, in the owner's words", () => {
  it("lists each changed field once and puts the added services under Services", () => {
    expect(
      describeGoogleSuggestions({ fields: ["serviceItems", "phoneNumbers", "serviceItems"], services: ["Blood test", "ECG"] })
    ).toEqual([
      { label: "Services", items: ["Blood test", "ECG"] },
      { label: "Phone number", items: [] },
    ]);
  });

  it("says nothing when Google changed nothing, and cleans up a field name it does not know", () => {
    expect(describeGoogleSuggestions({ fields: [], services: [] })).toEqual([]);
    expect(fieldLabel("profile.someNewField")).toBe("Some new field");
  });
});

describe("googleAddedServices", () => {
  const categories = undefined;
  const free = (name: string) => ({ freeFormServiceItem: { label: { displayName: name } } });

  it("returns only the services Google added that the owner's list lacks, ignoring case", () => {
    const added = googleAddedServices(
      { serviceItems: [free("Facial")], categories },
      { fields: ["serviceItems"], serviceItems: [free("facial"), free("Hair spa")] }
    );
    expect(added).toEqual(["Hair spa"]);
  });

  it("is empty when Google changed no services", () => {
    expect(googleAddedServices({ serviceItems: [free("Facial")], categories }, null)).toEqual([]);
    expect(googleAddedServices({ serviceItems: [free("Facial")], categories }, { fields: ["phoneNumbers"], serviceItems: undefined })).toEqual([]);
  });
});
