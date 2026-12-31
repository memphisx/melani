import { test,expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

for (const width of [390, 1024, 1440]) {
  test('editor and keyboard controls at '+width+'px', async ({ page }) => {
    await page.setViewportSize({width,height:840});
    await page.goto('/');
    const button = (name:string) => page.getByRole('button',{name,exact:true}).last();
    await button('Continue').click();
    await button('Start writing').click();
    await button('New file').click();
    await page.locator('.ProseMirror').click();
    await page.keyboard.insertText('Καλημέρα');
    await page.keyboard.press('F1');
    const input = page.getByRole('combobox',{name:'Find a command'});
    await expect(input).toBeFocused();
    const scan = async (selector:string) => {
      const results = await new AxeBuilder({page}).include(selector).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
      const issues = results.violations.map(v=>[v.id,v.nodes.slice(0,3).map(n=>n.target.join(' '))]);
      expect.soft(issues).toEqual([]);
    };
    await scan('#mm-command-results');
    await input.fill('PDF and scan reader');
    await input.press('Enter');
    const region = page.getByRole('region',{name:'PDF and scan reader'});
    await expect(region).toBeVisible();
    await expect(region).toBeInViewport({ratio:0.98});
    await scan('section[aria-label="PDF and scan reader"]');
    await button('Close reader').click();
    await expect(region).toBeHidden();
    await page.keyboard.press('F1');
    await input.fill('Review');
    await input.press('Enter');
    await expect(page.getByText('Track changes',{exact:true})).toBeVisible();
    await scan('section[aria-label="Document review"]');
    await scan('.mm-winbar');
    await expect(page.locator('.ProseMirror')).toContainText('Καλημέρα');
  });
}

test('document buttons and close controls are independent keyboard targets',async ({page}) => {
  await page.goto('/');
  const button = (name:string) => page.getByRole('button',{name,exact:true}).last();
  await button('Continue').click();
  await button('Start writing').click();
  await button('New file').click();
  await button('New document').click();
  const labels = page.locator('.is-header .mm-doctab__label');
  await expect(labels).toHaveCount(2);
  await labels.last().press('ArrowLeft');
  await expect(labels.first()).toHaveAttribute('aria-pressed','true');
  await labels.first().press('End');
  await expect(labels.last()).toBeFocused();
  await labels.last().press('Tab');
  await expect(page.locator('.is-header .mm-doctab__x').last()).toBeFocused();
});

for(const width of [390,1440]){
  test('private writing controls fit and have accessible names at '+width+'px',async({page})=>{
    await page.setViewportSize({width,height:840});
    await page.goto('/');
    const button=(name:string)=>page.getByRole('button',{name,exact:true}).last();
    await button('Continue').click();
    await button('Start writing').click();
    await page.keyboard.press('F1');
    const input=page.getByLabel('Find a command');
    await input.fill('Encrypted workspace');
    await input.press('Enter');
    await button('New workspace').click();
    await expect(page.getByLabel('Private Markdown')).toBeInViewport();
    const scan=await new AxeBuilder({page}).include('.mm-private-editor').withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();
    expect(scan.violations.map(v=>[v.id,v.nodes.map(n=>n.target)])).toEqual([]);
    await button('Lock workspace').click();
    await button('Discard and lock').click();
  });
}
