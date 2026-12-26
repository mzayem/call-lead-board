import { NextResponse } from "next/server";
/** Wrap a route handler so thrown errors return {error}. */
export function handle<A extends unknown[]>(
  fn: (...a: A) => Promise<Response>,
) {
  return async (...a: A) => {
    try {
      return await fn(...a);
    } catch (e) {
      console.error(e);
      return NextResponse.json(
        { error: e instanceof Error ? e.message : "Server error" },
        { status: 500 },
      );
    }
  };
}
