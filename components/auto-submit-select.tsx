"use client";

import { useId, useRef } from "react";

type SelectOption = {
  label: string;
  value: string;
};

export function AutoSubmitSelect({
  label,
  name,
  defaultValue,
  options,
  formClassName,
  selectClassName
}: {
  label: string;
  name: string;
  defaultValue: string;
  options: SelectOption[];
  formClassName?: string;
  selectClassName?: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const inputId = useId();

  return (
    <form ref={formRef} method="get" className={formClassName}>
      <label htmlFor={inputId} className="sr-only">
        {label}
      </label>
      <select
        id={inputId}
        name={name}
        defaultValue={defaultValue}
        className={selectClassName}
        onChange={() => formRef.current?.requestSubmit()}
      >
        {options.map((option) => (
          <option key={`${name}-${option.value || "all"}`} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </form>
  );
}
