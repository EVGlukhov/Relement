import { useRef } from "./use-ref.js";
import { useState } from "./use-state.js";
import {
  hasFormErrors,
  useFormValidation,
  type FormValidationHandlers,
  type FormValidationErrors,
  type FormValidator,
} from "./use-form-validation.js";

export type FormActionFn<FormState> = (
  previousState: FormState,
  formData: FormData,
) => FormState | Promise<FormState>;

export type FormAction = (formData: FormData) => void;

export function useActionState<FormState>(
  action: FormActionFn<FormState>,
  initialState: FormState,
  validator?: FormValidator,
): [
  FormState,
  FormAction,
  boolean,
  FormValidationErrors,
  FormValidationHandlers,
] {
  const [state, setState] = useState(initialState);
  const [isPending, setIsPending] = useState(false);
  const { errors, validationHandlers, validateForm } =
    useFormValidation(validator);

  const isRunning = useRef(false);

  const formAction: FormAction = (formData) => {
    if (isRunning.current) return;

    isRunning.current = true;
    setIsPending(true);

    void validateForm(formData)
      .then(async (validationErrors) => {
        if (hasFormErrors(validationErrors)) return;

        const nextState = await action(state, formData);
        setState(() => nextState);
      })
      .finally(() => {
        isRunning.current = false;
        setIsPending(false);
      });
  };

  return [state, formAction, isPending, errors, validationHandlers];
}
