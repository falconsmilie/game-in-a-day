import { test } from '@playwright/test';

/**
 * Where a test saves a screenshot. Chromium's go straight into `artifacts/`, where the gate
 * reports point; Firefox and WebKit save theirs in a folder of their own, so a run in all
 * three engines keeps every picture.
 */
export function shot(name: string): string {
  const project = test.info().project.name;
  return project === 'chromium' ? `artifacts/${name}.png` : `artifacts/${project}/${name}.png`;
}
