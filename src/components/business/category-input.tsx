import { inputClass } from "@/components/forms/field";
import { CATEGORY_LABELS } from "@/server/business/categories";

type CategoryInputProps = {
  defaultValue?: string;
};

/**
 * Native `<datalist>`: gives search-as-you-type suggestions with zero client
 * JS, while still accepting any free-text category the list doesn't cover.
 */
export function CategoryInput({ defaultValue }: CategoryInputProps) {
  return (
    <>
      <input
        id="category"
        name="category"
        list="category-options"
        defaultValue={defaultValue}
        placeholder="Start typing, e.g. Salon, Plumber, Clinic"
        autoComplete="off"
        required
        className={inputClass}
      />
      <datalist id="category-options">
        {CATEGORY_LABELS.map((label) => (
          <option key={label} value={label} />
        ))}
      </datalist>
    </>
  );
}
