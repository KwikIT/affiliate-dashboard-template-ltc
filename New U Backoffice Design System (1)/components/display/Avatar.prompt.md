Avatar is the identity mark for distributors and team members. Initials are the default.

```jsx
<Avatar name="Maya Okafor" size={32} />
<Avatar name="Tomás Rivas" src="/photos/tomas.jpg" size={40} />
<AvatarStack people={['Maya Okafor','Tomás Rivas','Ada Lindqvist','Ruth Mensah','Sam Ortiz']} max={4} />
```

Sizes 24 / 32 / 40. The tint is hashed from the name, so a person is the same colour on every
screen. Stacks overlap −8 with a 2px canvas ring and collapse the remainder into "+N".
