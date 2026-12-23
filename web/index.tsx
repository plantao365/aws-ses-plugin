import { definePluginWeb } from '@plantao365/web-sdk';
import { EmailDetail } from './EmailDetail';
import { SesPage } from './SesPage';
import { TestEmailPage } from './TestEmailPage';
import { PERMISSION } from './types';
import './styles.css';

const ANY = [PERMISSION.viewEmails, PERMISSION.manageConfig];

export default definePluginWeb({
  routes: [
    { path: '', component: SesPage, permission: ANY },
    { path: 'test', component: TestEmailPage, permission: PERMISSION.manageConfig },
    { path: 'emails/:id', component: EmailDetail, permission: PERMISSION.viewEmails },
  ],
  nav: [
    {
      label: 'E-mail',
      group: 'integrations',
      permission: ANY,
      // Envelope, em traço.
      icon: ['M3 6h18v12H3z', 'M3 7l9 7 9-7'],
    },
  ],
});
