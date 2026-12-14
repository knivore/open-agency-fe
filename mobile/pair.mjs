import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

const output = execFileSync(
  'adb',
  [
    'shell',
    'am',
    'broadcast',
    '--user',
    '0',
    '--include-stopped-packages',
    '-n',
    'org.openagency.workspace/.PairDevice',
  ],
  { encoding: 'utf8', windowsHide: true }
);
const data = output.match(/result=0, data="([A-Za-z0-9+/=]+)"/);
if (!data)
  throw new Error(
    'The Android app did not return its public certificate. Unlock the phone and check USB debugging.'
  );
const phone = new X509Certificate(Buffer.from(data[1], 'base64'));
if (
  !phone.verify(phone.publicKey) ||
  !phone.subject.includes('CN=Open Agency Android')
) {
  throw new Error('Invalid phone certificate.');
}
writeFileSync(
  join(
    process.env.LOCALAPPDATA || process.env.HOME,
    'OpenAgency',
    'workspace-wifi',
    'phone.pem'
  ),
  phone.toString()
);
console.log('Paired Android key …' + phone.fingerprint256.slice(-11));
