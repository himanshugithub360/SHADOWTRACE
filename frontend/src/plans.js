// What the pricing section sells. Change names, prices and words here.
// `pay` is the address of the checkout page (Stripe, Razorpay, Paddle, ...). While it is empty nobody can be charged:
// the button says that paid plans are not open yet and offers the report for free.
export const PLANS = [
  {
    name: 'First look',
    price: '$0',
    per: 'no account, no card',
    line: 'For when you want to see if there is something to find.',
    gets: ['Who writes first and who writes most', 'How long each of you waits', 'The hours you really talk', 'Any of seven chat apps'], // prettier-ignore
    button: 'Start free',
  },
  {
    name: 'One case',
    price: '$4.99',
    per: 'once, for one chat',
    line: 'For the one conversation you can’t stop thinking about.',
    gets: ['Red and green flags, with the messages behind them', 'Interest level for each of you', 'The week it changed, and where it’s heading', 'AI coach and help with your reply', 'The full report to download'], // prettier-ignore
    button: 'Solve one case',
    best: 'Best for one answer',
    pay: '',
  },
  {
    name: 'Detective',
    price: '$9.99',
    per: 'a month, cancel any time',
    line: 'For dating, big groups and everyone who reads between the lines.',
    gets: ['Everything in One case', 'As many chats as you like', 'Groups: compare any two people', 'Coach and reply help for every chat'], // prettier-ignore
    button: 'Open every case',
    pay: '',
  },
];
