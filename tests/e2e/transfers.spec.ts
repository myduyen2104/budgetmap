import {test, expect, request} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {apiURL, chooseMonth, createWalletUI, expectNoOverflow, fillTransfer, loginThroughUI, openTransfer, selectCustomOption} from './transfer-helpers';

test('transfer lifecycle, wallet summaries and session isolation',async({page})=>{
  test.setTimeout(120000);
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
  const account=await loginThroughUI(page);
  const source=await createWalletUI(page,'Ví nguồn QA','5000000.10');
  const destination=await createWalletUI(page,'Ví nhận QA','1000000.20');
  const archived=await createWalletUI(page,'Ví lưu trữ QA','0');
  expect((await page.request.post(apiURL+'/wallets/'+archived+'/archive')).ok()).toBe(true);
  // Verify unchanged income/expense payloads through the same UI.
  for(const [type,amount] of [['INCOME','1000.15'],['EXPENSE','500.05']]) {
    await page.goto('/transactions');await expect(page.getByRole('button',{name:/Thêm giao dịch/})).toBeEnabled();await page.getByRole('button',{name:/Thêm giao dịch/}).click();
    await selectCustomOption(page, 'Loại giao dịch', type === 'INCOME' ? 'Thu nhập' : 'Chi tiêu');await page.getByLabel('Số tiền',{exact:true}).fill(amount);
    const walletResponse=await page.request.get(apiURL+'/wallets');const walletName=((await walletResponse.json()) as {items:{id:string;name:string}[]}).items.find((wallet)=>wallet.id===source)?.name;
    if (!walletName) throw new Error('Transaction test wallet is missing.');
    await selectCustomOption(page, 'Ví', walletName);
    const movementForm=page.getByRole('form',{name:'Form giao dịch'});
    await movementForm.getByLabel('Danh mục',{exact:true}).click();await movementForm.getByRole('option').first().click();await movementForm.getByLabel('Ngày',{exact:true}).fill('2026-09-01');
    const saved=page.waitForResponse(r=>new URL(r.url()).pathname.replace(/\/+$/, '').endsWith('/transactions') && r.request().method()==='POST');
    await page.getByRole('button',{name:'Lưu giao dịch',exact:true}).click();const response=await saved;expect(response.status()).toBe(201);
    const body=response.request().postDataJSON();expect(body).not.toHaveProperty('sourceWalletId');expect(body).not.toHaveProperty('destinationWalletId');expect(body).toHaveProperty('categoryId');
    const key=response.request().headers()['idempotency-key'];if (!key) throw new Error('Transaction create omitted Idempotency-Key.');expect(key).toMatch(/^[0-9a-f-]{36}$/i);
    const repeated=await page.request.post(apiURL+'/transactions',{headers:{'Idempotency-Key':key},data:body});expect(repeated.status()).toBe(201);expect((await repeated.json()).id).toBe((await response.json()).id);
  }
  await openTransfer(page);
  await expect(page.getByLabel('Ví nguồn',{exact:true}).locator(`option[value="${archived}"]`)).toHaveCount(0);
  await fillTransfer(page,source,destination);
  const created=page.waitForResponse(r=>new URL(r.url()).pathname.replace(/\/+$/, '').endsWith('/transfers') && r.request().method()==='POST');
  await page.getByRole('button',{name:'Chuyển tiền',exact:true}).click();const response=await created;expect(response.status()).toBe(201);
  expect(response.request().postDataJSON()).not.toHaveProperty('categoryId');expect(response.request().postDataJSON()).not.toHaveProperty('walletId');
  const transfer:{id:string;amount:string}=await response.json();expect(transfer.amount).toBe('1250000.50');
  const idempotencyKey=response.request().headers()['idempotency-key'];if (!idempotencyKey) throw new Error('Transfer create omitted Idempotency-Key.');expect(idempotencyKey).toMatch(/^[0-9a-f-]{36}$/i);
  const repeatedTransfer=await page.request.post(apiURL+'/transfers',{headers:{'Idempotency-Key':idempotencyKey},data:response.request().postDataJSON()});expect(repeatedTransfer.status()).toBe(201);expect((await repeatedTransfer.json()).id).toBe(transfer.id);
  const history=page.getByRole('region',{name:'Lịch sử chuyển tiền'});
  await expect(history.getByText('Ví nguồn QA → Ví nhận QA')).toBeVisible();await expect(page.getByRole('status')).toContainText('Đã chuyển tiền');await expectNoOverflow(page);
  const expandFilters=page.getByRole('button',{name:'Mở bộ lọc khác',exact:true});if(await expandFilters.isVisible()) await expandFilters.click();
  const filters=page.getByRole('region',{name:'Bộ lọc'});
  await filters.getByLabel('Ví').click();await filters.getByRole('option',{name:'Ví nhận QA'}).click();await expect(history.getByText('Chuyển tiền kiểm thử')).toBeVisible();
  await chooseMonth(page,'Tháng 8 2026');await expect(history.getByText('Chưa có chuyển tiền',{exact:true})).toBeVisible();
  await chooseMonth(page,'Tháng 9 2026');await expect(history.getByText('Chuyển tiền kiểm thử')).toBeVisible();
  const attacker=await request.newContext();
  try {
    const username=`o${randomUUID().replaceAll('-','').slice(0,12)}`, password='E2ePassword123!';
    expect((await attacker.post(apiURL+'/auth/register',{data:{username,password}})).ok()).toBe(true);expect((await attacker.post(apiURL+'/auth/login',{data:{username,password}})).ok()).toBe(true);
    expect((await attacker.get(apiURL+'/transfers/'+transfer.id)).status()).toBe(404);
    expect((await attacker.patch(apiURL+'/transfers/'+transfer.id,{data:{amount:'1'}})).status()).toBe(404);
    expect((await attacker.delete(apiURL+'/transfers/'+transfer.id)).status()).toBe(404);
    const isolated=await attacker.get(apiURL+'/wallets');expect((await isolated.json()).items).toEqual([]);
  } finally {await attacker.dispose();}
  async function balances(sourceBalance:string,destBalance:string,outgoing:string) {
    await page.goto('/wallets');await expect(page.getByRole('article',{name:'Ví Ví nguồn QA',exact:true})).toBeVisible();
    const r=await page.request.get(apiURL+'/wallets');expect(r.status()).toBe(200);
    const data:{items:{id:string;currentBalance:string;incomingTransferAmount:string;outgoingTransferAmount:string;totalIncome:string;totalExpense:string}[]}=await r.json();
    const src=data.items.find(w=>w.id===source),dst=data.items.find(w=>w.id===destination);
    expect(src).toMatchObject({currentBalance:sourceBalance,outgoingTransferAmount:outgoing,totalIncome:'1000.15',totalExpense:'500.05'});
    expect(dst).toMatchObject({currentBalance:destBalance,incomingTransferAmount:outgoing,totalIncome:'0.00',totalExpense:'0.00'});
    for (const endpoint of ['/dashboard','/reports/monthly']) {
      const report=await page.request.get(apiURL+endpoint+'?month=2026-09');
      expect(report.status()).toBe(200);
      expect(await report.json()).toMatchObject({actualIncome:'1000.15',actualExpense:'500.05'});
    }
    await expectNoOverflow(page);
  }
  await balances('3750499.70','2250000.70','1250000.50');
  await expect(page.getByRole('article',{name:'Ví Ví nguồn QA',exact:true})).toContainText('3.750.499,70');
  await page.goto('/transactions');await chooseMonth(page,'Tháng 9 2026');
  await history.getByRole('button',{name:'Sửa chuyển tiền',exact:true}).click();await expect(page.getByLabel('Số tiền',{exact:true})).toHaveValue('1.250.000,50');
  await page.getByLabel('Số tiền',{exact:true}).fill('2000000.25');await page.getByRole('button',{name:'Cập nhật',exact:true}).click();await expect(page.getByRole('status')).toContainText('Đã cập nhật');
  await balances('3000499.95','3000000.45','2000000.25');
  await page.goto('/transactions');await chooseMonth(page,'Tháng 9 2026');await history.getByRole('button',{name:'Sửa chuyển tiền',exact:true}).click();
  await page.getByRole('button',{name:'Xóa giao dịch',exact:true}).click();
  const deleteDialog=page.getByRole('dialog',{name:'Xóa chuyển tiền?'});
  await expect(deleteDialog).toBeVisible();await expect(deleteDialog.getByRole('button',{name:'Hủy',exact:true})).toBeFocused();
  await page.keyboard.press('Escape');await expect(deleteDialog).toHaveCount(0);await expect(page.getByRole('button',{name:'Xóa giao dịch',exact:true})).toBeFocused();
  await page.getByRole('button',{name:'Xóa giao dịch',exact:true}).click();await page.getByRole('button',{name:'Xác nhận xóa',exact:true}).click();await expect(history.getByText('Chưa có chuyển tiền',{exact:true})).toBeVisible();
  await balances('5000500.20','1000000.20','0.00');
  await page.reload();expect((await page.request.get(apiURL+'/auth/me')).status()).toBe(200);expect((await (await page.request.get(apiURL+'/auth/me')).json()).username).toBe(account.username);
  expect((await page.request.get(apiURL+'/transfers/'+transfer.id)).status()).toBe(404);
  const menu=page.getByRole('button',{name:'Mở menu',exact:true});if(await menu.isVisible()) await menu.click();
  await page.getByRole('button',{name:/Đăng xuất/}).click();await expect(page).toHaveURL(/\/login\/?$/);expect((await page.request.get(apiURL+'/wallets')).status()).toBe(401);
  expect(errors).toEqual([]);
});

test('transaction retry after a lost response reuses its idempotency key',async({page})=>{
  await loginThroughUI(page);
  const walletId=await createWalletUI(page,'Retry wallet','0.00');
  const walletsResponse=await page.request.get(apiURL+'/wallets');
  const walletName=((await walletsResponse.json()) as {items:{id:string;name:string}[]}).items.find(wallet=>wallet.id===walletId)?.name;
  const categoriesResponse=await page.request.get(apiURL+'/categories');
  const categories=((await categoriesResponse.json()) as {items:{id:string;name:string;type:string}[]}).items;
  const category=categories.find(item=>item.type==='EXPENSE');
  if(!walletName||!category) throw new Error('Retry test references are missing.');

  await page.goto('/transactions');
  await page.getByRole('button',{name:/Thêm giao dịch/}).click();
  await selectCustomOption(page,'Loại giao dịch','Chi tiêu');
  await page.getByLabel('Số tiền',{exact:true}).fill('1234.56');
  await selectCustomOption(page,'Ví',walletName);
  const form=page.getByRole('form',{name:'Form giao dịch'});
  await form.getByLabel('Danh mục',{exact:true}).click();
  await form.getByRole('option',{name:category.name,exact:true}).click();
  await form.getByLabel('Ngày',{exact:true}).fill('2026-11-17');
  await form.getByLabel('Ghi chú',{exact:true}).fill('Retry after lost response');

  let firstKey='';
  let secondKey='';
  let createAttempts=0;
  await page.route('**/api/transactions',async route=>{
    if(route.request().method()!=='POST') return route.continue();
    const key=route.request().headers()['idempotency-key']??'';
    createAttempts+=1;
    if(createAttempts===1){
      firstKey=key;
      const committedResponse=await route.fetch();
      expect(committedResponse.status()).toBe(201);
      await committedResponse.dispose();
      return route.abort('failed');
    }
    secondKey=key;
    return route.continue();
  });
  await form.getByRole('button',{name:'Lưu giao dịch',exact:true}).click();
  await expect(form.getByRole('alert')).toBeVisible();
  await expect(form.getByLabel('Số tiền',{exact:true})).toHaveValue('1.234,56');
  await form.getByRole('button',{name:'Lưu giao dịch',exact:true}).click();
  await expect(page.getByRole('status')).toContainText('Đã thêm giao dịch.');
  expect(firstKey).toMatch(/^[0-9a-f-]{36}$/i);
  expect(secondKey).toBe(firstKey);
  const transactions=await page.request.get(apiURL+'/transactions');
  expect(transactions.status()).toBe(200);
  const transactionData=await transactions.json() as {items:{amount:string;note:string}[];total:number};
  expect(transactionData.total).toBe(1);
  expect(transactionData.items[0]).toMatchObject({amount:'1234.56',note:'Retry after lost response'});
  const finalWallets=await page.request.get(apiURL+'/wallets');
  const wallet=(((await finalWallets.json()) as {items:{id:string;currentBalance:string}[]}).items).find(item=>item.id===walletId);
  expect(wallet?.currentBalance).toBe('-1234.56');
});
