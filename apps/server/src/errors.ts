/** An error whose message is written for the person using the app. */
export class UserError extends Error {
  status: number; code: string;
  constructor(status: number, code: string, message: string) { super(message); this.status = status; this.code = code; }
}
export const notFound = (message = 'This file does not exist, or you do not have access to it.') => new UserError(404, 'not_found', message);
export const forbidden = (message = 'You do not have permission to do that.') => new UserError(403, 'forbidden', message);
