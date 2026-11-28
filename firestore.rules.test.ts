import { assertFails, assertSucceeds, initializeTestEnvironment, RulesTestEnvironment } from '@firebase/rules-unit-testing';
import * as fs from 'fs';

let testEnv: RulesTestEnvironment;

export async function runSecurityRulesVerification() {
  testEnv = await initializeTestEnvironment({
    projectId: 'spare-parts-erp-test',
    firestore: {
      rules: fs.readFileSync('firestore.rules', 'utf8'),
    },
  });

  const viewerCtx = testEnv.authenticatedContext('viewer-1', {
    email: 'viewer@plant.local',
    email_verified: true,
  });
  const unverifiedCtx = testEnv.authenticatedContext('spoof-1', {
    email: 'artkitthana@gmail.com',
    email_verified: false,
  });

  // Dirty Dozen Verification assertions
  await assertFails(viewerCtx.firestore().collection('role_passcodes').doc('super_admin').get());
  await assertFails(unverifiedCtx.firestore().collection('parts').doc('0601000015').get());
  await assertFails(viewerCtx.firestore().collection('stock_balances').doc('0601000015__0500__GEN').set({
    partId: '0601000015',
    partCode: '0601000015',
    partName: 'Test',
    warehouseCode: '0500',
    locationCode: 'GEN',
    onHand: -1,
    unitPrice: 100,
    minStock: 2,
    updatedAt: new Date().toISOString()
  }));
  await assertFails(viewerCtx.firestore().collection('stock_transactions').doc('tx-1').delete());
  await assertFails(viewerCtx.firestore().collection('audit_logs').doc('log-1').delete());

  await testEnv.cleanup();
}

export { assertSucceeds };
