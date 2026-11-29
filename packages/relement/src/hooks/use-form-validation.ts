import { useRef } from "./use-ref.js";
import { useState } from "./use-state.js";

export interface FormValidationErrors {
  fields: Record<string, string[]>;
  form: string[];
}

export type FormValidator = (
  formData: FormData,
) => FormValidationErrors | Promise<FormValidationErrors>;

export interface FormValidationHandlers {
  onBlur: (event: Event) => void;
  onInput: (event: Event) => void;
  onChange: (event: Event) => void;
  isValidating: boolean;
}

export interface UseFormValidationResult {
  errors: FormValidationErrors;
  validationHandlers: FormValidationHandlers;
  validateForm: (formData: FormData) => Promise<FormValidationErrors>;
}

function emptyErrors(): FormValidationErrors {
  return { fields: {}, form: [] };
}

export function hasFormErrors(errors: FormValidationErrors): boolean {
  return (
    errors.form.length > 0 ||
    Object.values(errors.fields).some((message) => message.length > 0)
  );
}

export function useFormValidation(
  validator?: FormValidator,
): UseFormValidationResult {
  const [errors, setErrors] = useState<FormValidationErrors>(emptyErrors());
  const [isValidating, setIsValidating] = useState(false);
  const validationVersion = useRef(0);

  const validateForm = async (
    formData: FormData,
  ): Promise<FormValidationErrors> => {
    const version = ++validationVersion.current;

    if (!validator) {
      const nextErrors = emptyErrors();
      setErrors(nextErrors);
      setIsValidating(false);
      return nextErrors;
    }

    setIsValidating(true);

    try {
      const nextErrors = await validator(formData);

      if (version === validationVersion.current) {
        setErrors(nextErrors);
      }

      return nextErrors;
    } finally {
      if (version === validationVersion.current) {
        setIsValidating(false);
      }
    }
  };

  const validateFieldEvent = (event: Event): void => {
    if (!validator) return;

    const field = event.currentTarget;
    if (!(field instanceof HTMLElement) || !("form" in field)) return;

    const form = field.form;
    if (!(form instanceof HTMLElement) || form.localName !== "form") return;

    void validateForm(new FormData(form as HTMLFormElement));
  };

  const validationHandlers: FormValidationHandlers = {
    onBlur: validateFieldEvent,
    onInput: validateFieldEvent,
    onChange: validateFieldEvent,
    isValidating,
  };

  return {
    errors,
    validateForm,
    validationHandlers,
  };
}
