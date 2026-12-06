// Lab comparisons also run against snapshots with toggle buttons in a named group.
export function segmentGroup(page, name) {
  const label = { name, exact: true };
  return page.getByRole('radiogroup', label).or(page.getByRole('group', label));
}

export function segmentOption(group, name, selected) {
  const label = { name, exact: true };
  return group.getByRole('radio', { ...label, checked: selected })
    .or(group.getByRole('button', { ...label, pressed: selected }));
}

export function chartPeriod(page, name) {
  return segmentOption(segmentGroup(page, 'Período'), name);
}
