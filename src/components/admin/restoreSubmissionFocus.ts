export function restoreSubmissionFocus(id: string) {
  requestAnimationFrame(() => {
    if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"]')) {
      return;
    }
    const buttons = document.querySelectorAll<HTMLButtonElement>("[data-submission-action]");
    for (const button of buttons) {
      if (button.dataset.submissionAction === id && button.getClientRects().length > 0) {
        button.focus();
        break;
      }
    }
  });
}
