import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import DairyPrimaryLayout from '../src/components/DairyPrimaryLayout.js';

test('Dairy primary layout keeps the statement in a right-side aside', () => {
  const html = renderToStaticMarkup(React.createElement(DairyPrimaryLayout, {
    main: React.createElement('span', null, 'Calendar'),
    statement: React.createElement('span', null, 'Monthly statement'),
  }));

  assert.match(html, /class="dairy-primary-main"[^>]*><span>Calendar<\/span>/);
  assert.match(html, /<aside class="dairy-statement-column"><span>Monthly statement<\/span><\/aside>/);
  assert.ok(html.indexOf('Calendar') < html.indexOf('Monthly statement'));
});
