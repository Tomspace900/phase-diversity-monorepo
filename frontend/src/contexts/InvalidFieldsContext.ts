import { createContext, useCallback, useState } from "react";

type ReportInvalidField = (fieldId: string, invalid: boolean) => void;

/**
 * Lets a form know that one of its fields shows a text that is not a valid value: the form's
 * state still holds the previous value, so it must not be used for a computation.
 */
export const InvalidFieldsContext = createContext<ReportInvalidField>(() => {});

export const useInvalidFields = (): {
  hasInvalidFields: boolean;
  reportInvalidField: ReportInvalidField;
} => {
  const [invalidIds, setInvalidIds] = useState<string[]>([]);
  const reportInvalidField = useCallback<ReportInvalidField>((fieldId, invalid) => {
    setInvalidIds((prev) => {
      const others = prev.filter((id) => id !== fieldId);
      return invalid ? [...others, fieldId] : others;
    });
  }, []);
  return { hasInvalidFields: invalidIds.length > 0, reportInvalidField };
};
