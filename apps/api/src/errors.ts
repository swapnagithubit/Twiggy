export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public details: Record<string, unknown> = {},
    public status = 400,
  ) {
    super(message);
  }
  toJSON() {
    return { error: this.code, message: this.message, ...this.details };
  }
}
