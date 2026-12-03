"use client"; // loads BE status in the browser and offers retry

import { HealthResponseSchema, type HealthResponse } from "@seo/shared";
import { useCallback, useEffect, useState } from "react";
import { callBe, errorMessage } from "@/lib/be-client";

type State = { health?: HealthResponse; error?: string };

const load = () =>
  callBe(HealthResponseSchema, "health").then(
    (health): State => ({ health }),
    (error): State => ({ error: errorMessage(error) }),
  );

export function HealthCard() {
  const [state, setState] = useState<State>({});

  useEffect(() => {
    let active = true;
    load().then((next) => active && setState(next));
    return () => {
      active = false;
    };
  }, []);

  const retry = useCallback(() => {
    setState({});
    load().then(setState);
  }, []);

  return (
    <section className="rounded border p-4">
      <h2 className="font-semibold">Trạng thái BE</h2>
      {state.health ? (
        <p>
          BE: OK · DB: {state.health.db ? "OK" : "Lỗi"} · Redis: {state.health.redis ? "OK" : "Lỗi"}
        </p>
      ) : state.error ? (
        <p role="alert" className="text-red-600">
          {state.error}
        </p>
      ) : (
        <p>Đang kiểm tra...</p>
      )}
      <button type="button" onClick={retry} className="mt-2 rounded border px-3 py-1 text-sm">
        Thử lại
      </button>
    </section>
  );
}
