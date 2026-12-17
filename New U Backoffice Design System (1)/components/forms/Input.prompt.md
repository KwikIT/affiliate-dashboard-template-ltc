Input is the standard labelled text field for every form in the back office.

```jsx
<Input label="Recipient email" placeholder="name@example.com"
       helper="We'll send a transfer notice here." />

<Input label="Withdraw amount" prefix="$" value="1,250.00"
       helper="Available to withdraw: $4,575.27"
       suffix={<span style={{fontWeight:500,fontSize:12,color:'var(--nf-text-brand)'}}>Max</span>} />

<Input label="Recipient email" value="jordan.reyes@" error="Enter a complete email address." />
```

Single column, max field width 480. Gap 16 between fields, 24 between field groups. Required
fields carry no asterisk — mark the optional ones instead. Validate on blur; the error replaces
the helper line so the field never changes height.

For the app header's search, use SearchField, not Input — it is a different component with
different geometry (36 tall, radius 4, recessed).
