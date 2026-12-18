import React from 'react';

export default function DairyPrimaryLayout({ main, statement }) {
  return React.createElement(
    'div',
    { className: 'dairy-primary-layout' },
    React.createElement('div', { className: 'dairy-primary-main' }, main),
    React.createElement('aside', { className: 'dairy-statement-column' }, statement),
  );
}
