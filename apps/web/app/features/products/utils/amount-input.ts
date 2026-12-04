export const MAX_PRODUCT_AMOUNT = 999_999_999.999;
export const MAX_PRODUCT_AMOUNT_LENGTH = 13;

export function sanitizeProductAmountInput(value: string | number): string {
  const normalized = String(value)
    .replace(/,/gu, ".")
    .replace(/[^\d.]/gu, "");
  const separatorIndex = normalized.indexOf(".");
  const integerPart = (
    separatorIndex === -1 ? normalized : normalized.slice(0, separatorIndex)
  ).slice(0, 9);

  if (separatorIndex === -1) return integerPart;

  const decimalPart = normalized
    .slice(separatorIndex + 1)
    .replace(/\./gu, "")
    .slice(0, 3);
  return `${integerPart}.${decimalPart}`;
}
