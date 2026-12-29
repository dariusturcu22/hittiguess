export function extractErrorMessage(error: unknown, fallbackMessage: string): string {
  if (typeof error === "object" && error !== null && "response" in error) {
    const errorResponse = (
      error as {
        response?: {
          data?: {
            message?: string;
            errors?: Array<{ defaultMessage?: string }>;
          };
        };
      }
    ).response;
    if (errorResponse?.data?.errors && errorResponse.data.errors.length > 0) {
      const fieldMessages = errorResponse.data.errors
        .map((entry) => entry.defaultMessage)
        .filter((message): message is string => Boolean(message));
      if (fieldMessages.length > 0) {
        return fieldMessages.join(". ");
      }
    }
    if (errorResponse?.data?.message) {
      return errorResponse.data.message;
    }
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return fallbackMessage;
}
