/** An expected, user-explainable failure (as opposed to a bug). */
export class DomainError extends Error {
  constructor(
    public code:
      | "EMPTY"
      | "TOO_MANY"
      | "BAD_QTY"
      | "ITEM_UNAVAILABLE"
      | "SOLD_OUT"
      | "TABLE_NOT_FOUND"
      | "ORDER_NOT_FOUND"
      | "ORDER_CLOSED"
      | "SESSION_CLOSED"
      | "UNDERPAID"
      | "BAD_AMOUNT"
      | "NOT_FOUND"
      | "NEED_PIN"
      | "PRICE_CHANGED"
      | "INVALID",
    message: string,
    public detail?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export function isDomainError(e: unknown): e is DomainError {
  return e instanceof DomainError;
}

/** Thai message safe to show a person. */
export function explain(e: unknown): string {
  if (isDomainError(e)) return e.message;
  return "เกิดข้อผิดพลาด ลองใหม่อีกครั้ง";
}
