// Exercise the visible Radix listbox, including options portalled into a drawer.
export async function chooseOption(trigger, choice) {
  await trigger.click();
  const list = trigger.page().getByRole("listbox");
  const option = typeof choice === "object"
    ? list.getByRole("option", { name: choice.label, exact: true })
    : list.locator('[role="option"][data-value=' + JSON.stringify(String(choice)) + ']');
  await option.click();
}
