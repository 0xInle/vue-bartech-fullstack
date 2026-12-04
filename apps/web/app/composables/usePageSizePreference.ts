import { onMounted, watch } from "vue";

const STORAGE_KEY = "indiebar-page-size";
const PAGE_SIZE_OPTIONS = [10, 20, 30] as const;
type PageSize = (typeof PAGE_SIZE_OPTIONS)[number];

export function usePageSizePreference() {
  const pageSize = useState<PageSize>("page-size-preference", () => 20);
  const initialized = useState("page-size-preference-initialized", () => false);

  if (import.meta.client) {
    onMounted(() => {
      if (initialized.value) return;
      const savedPageSize = Number(localStorage.getItem(STORAGE_KEY));
      if (PAGE_SIZE_OPTIONS.includes(savedPageSize as PageSize))
        pageSize.value = savedPageSize as PageSize;
      initialized.value = true;
    });
    watch(pageSize, (value) => {
      if (initialized.value) localStorage.setItem(STORAGE_KEY, String(value));
    });
  }

  function setPageSize(value: number): void {
    if (PAGE_SIZE_OPTIONS.includes(value as PageSize)) pageSize.value = value as PageSize;
  }

  return { pageSize, pageSizeOptions: [...PAGE_SIZE_OPTIONS], setPageSize };
}
