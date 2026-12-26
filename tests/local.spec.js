import {test,expect} from '@playwright/test'
import {pathToFileURL} from 'node:url'
test('direct file explains the launcher and HTTP runs solo',async({page,baseURL})=>{
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.goto(pathToFileURL('public/index.html').href)
  await expect(page.locator('#local')).toContainText('Play-Futtobe.cmd')
  await expect(page.locator('#menu')).toBeHidden()
  await page.goto(process.env.TEST_LAUNCHER?'http://127.0.0.1:4173':baseURL)
  await expect(page.locator('#local')).not.toBeVisible()
  await page.waitForFunction(()=>!!document.querySelector('#soloBtn').onclick)
  await page.click('#soloBtn')
  await expect(page.locator('#ranking .row')).toHaveCount(4)
  await expect(page.locator('#time')).toHaveText('2:59')
  await page.click('#exit')
  await expect(page.locator('#panel')).toContainText('Paused')
  expect(errors).toEqual([])
})
