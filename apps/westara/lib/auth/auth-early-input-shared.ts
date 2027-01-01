/**
 * Sign-in forms are plain HTML until React has taken over. In that time the
 * browser would send the form itself: the page reloads as `/login?email=…`, no
 * letter goes out, and React then empties the fields it finds.
 *
 * The script runs while the page is parsed. It holds the submit and remembers
 * what was typed. `releaseAuthEarlyInput` hands both to React afterwards.
 */

export type AuthEarlyInputState = {
  /** Typed text by field id. Lives in this page only, until React is ready. */
  values: Record<string, string>;
  form: HTMLFormElement | null;
  /** Reloads the page when a submit waits and React never comes. */
  timer?: ReturnType<typeof setTimeout>;
  stop: () => void;
};

declare global {
  interface Window {
    __wstAuthEarly?: AuthEarlyInputState;
  }
}

/** On <html> while a submit waits, so the button can look pressed. */
export const AUTH_EARLY_SUBMIT_ATTRIBUTE = "data-auth-early-submit";

/**
 * How long a submit may wait once every file of the page has loaded or failed.
 * Then the page starts again: a missing script would leave the button dead.
 * A slow download does not count, the page has not finished loading then.
 */
export const AUTH_EARLY_GIVE_UP_MS = 8000;

/** A form with its own `action` works without React and is left alone. */
export const AUTH_EARLY_INPUT_SCRIPT = `(function(){var w=window,d=document,r=d.documentElement;if(w.__wstAuthEarly)return;var s={values:{},form:null,stop:stop};w.__wstAuthEarly=s;function ours(n){return n&&n.closest&&n.closest(".auth-stage")}function keep(n){if(n.tagName==="INPUT"&&n.id&&!/^(checkbox|radio|hidden|submit|button)$/.test(n.type))s.values[n.id]=n.value}function typed(e){if(ours(e.target))keep(e.target)}function sent(e){var f=e.target;if(!ours(f)||f.hasAttribute("action"))return;e.preventDefault();if(!s.form){if(d.readyState==="complete")wait();else w.addEventListener("load",wait)}for(var i=0;i<f.elements.length;i++)keep(f.elements[i]);s.form=f;r.setAttribute("${AUTH_EARLY_SUBMIT_ATTRIBUTE}","")}function wait(){s.timer=setTimeout(function(){w.location.reload()},${AUTH_EARLY_GIVE_UP_MS})}function stop(){clearTimeout(s.timer);w.removeEventListener("load",wait);d.removeEventListener("input",typed,true);d.removeEventListener("change",typed,true);d.removeEventListener("submit",sent,true);r.removeAttribute("${AUTH_EARLY_SUBMIT_ATTRIBUTE}");delete w.__wstAuthEarly}d.addEventListener("input",typed,true);d.addEventListener("change",typed,true);d.addEventListener("submit",sent,true)})()`;

type ReactInput = HTMLInputElement & {
  /** React's note of the last value it knows. Internal, so optional here. */
  _valueTracker?: { setValue: (value: string) => void };
};

function write(input: HTMLInputElement, value: string) {
  // React watches its own `value` property, so go through the browser's.
  Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set?.call(input, value);
}

/**
 * Tell React what is in the field. React empties it at its next update, not at
 * once. Until then the text is on screen but not in React, which sees no change.
 */
function setText(input: ReactInput, value: string) {
  const typed = () =>
    input.dispatchEvent(new Event("input", { bubbles: true }));
  if (input.value === value && input._valueTracker) {
    // The person may still be typing here. Writing to the field would move the
    // cursor and cut off a phone keyboard's unfinished word.
    input._valueTracker.setValue("");
  } else {
    write(input, "");
    typed();
    write(input, value);
  }
  typed();
}

/** The field itself, or null when React shows a different form by now. */
function fieldById(id: string): HTMLInputElement | null {
  const field = document.getElementById(id);
  return field instanceof HTMLInputElement ? field : null;
}

/**
 * Call once React owns the form: puts the text back through the normal
 * `onChange`, then sends the form if somebody already did.
 */
export function releaseAuthEarlyInput() {
  const early = window.__wstAuthEarly;
  if (!early) return;
  const { values, form } = early;
  early.stop();
  // The server cannot know that this browser prefers the password form. The
  // address belongs in there too; the password form is not sent for anyone.
  const other = document.querySelector<HTMLInputElement>(
    '.auth-stage input[type="email"]',
  );
  for (const [id, value] of Object.entries(values)) {
    const field =
      fieldById(id) ?? (value.includes("@") && !other?.value ? other : null);
    if (field && !field.readOnly) setText(field, value);
  }
  if (!form) return;
  const ids = Array.from(form.elements, (element) => element.id);
  // The next task: by then the form's handler has seen the text above.
  setTimeout(() => {
    // React may have built the form anew. Then its fields are in the new one.
    const current = form.isConnected
      ? form
      : ids.map((id) => id && fieldById(id)?.form).find(Boolean);
    if (current) current.requestSubmit?.();
  }, 0);
}
