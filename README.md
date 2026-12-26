# AI support inbox

**Example: a support team with 1,000 emails a month can save about 33 hours a month.** Urgent emails are on top, most replies are already written, and a person approves each one before it goes out.

Author: [Jan Osicka](https://github.com/jan-osicka)

![Sample emails after one click: urgent ones on top, each with a topic, and either a reply to approve or a note that a person must answer](docs/result.png)

## How much time it can save

| Emails a month | Hours saved a month |
|---|---|
| 500 | about 17 |
| **1,000** | **about 33** |
| 3,000 | about 100 |

Put in your own numbers. This example counts with a usable reply for two thirds of the emails, four minutes to write one yourself and one minute to check it.

## What it does for your team

- **Urgent emails come first.** A customer who wants to cancel before the parcel ships is on top. The sample shop sells tea, and a question about brewing can wait.
- **Replies are ready in seconds.** They are written from your own help pages, in English, Czech or Slovak, and you can add more languages.
- **You stay in control.** Someone on your team reads the reply and writes "ok", and only then it goes to the customer.
- **Sensitive emails go to a person.** Rules look for legal threats, disputed payments, health questions and data requests.
- **Every email has a topic**, so it is easy to see who should take it.

![An agent opens an urgent email in Chatwoot, reads the draft, writes ok, and the reply goes out](docs/approve.gif)

## Tested on 800 emails

I tested it on 800 invented emails in several languages, with typos and unclear questions. An email counted as correct when the reply had the right facts from the right help page, or when it went to a person if it should.

The first run handled 78% of them correctly. After a round of improvements, the same emails reached **94%**, at about 5 seconds per email.

## It learns from corrections

This is my favourite part. Someone on the team corrects one reply about gift cards, and the tool shows that the help page still has the old rule. It also suggests the new text. When you fix the page, later replies use the new text, and customers who read the page see it too.

![Suggested changes to the help pages, old and new text side by side](docs/help-pages.png)

## You see the results every week

The team lead gets the numbers every Monday: how many replies went out unchanged, which topics still need a person and how fast customers got an answer. This is an example report with invented numbers.

![Weekly numbers by topic: replies sent unchanged, rewritten and for a person, and the time to the first reply](docs/weekly.png)

## Why Chatwoot

The replies wait for approval in [Chatwoot](https://github.com/chatwoot/chatwoot), an open-source alternative to Intercom, Zendesk and Salesforce Service Cloud. I chose it because a company can try everything without paying for a helpdesk. You can also run it on your own server, and with a local AI model the customer emails do not leave it.

If you already use another helpdesk, it can be connected through a webhook.

## Who made it

I am Jan and I led customer support. Sorting the inbox took a large part of the day, so I built this with n8n and an AI coding assistant.

In a new team I would start with one topic for two weeks, count how many replies go out unchanged and then add the next topic.

**Do you want to see it on your own type of emails? Write to me on [LinkedIn](https://www.linkedin.com/in/jan-osicka/).**

---

# For the technical team

It runs in [n8n](https://n8n.io), a tool that connects apps and automates the steps between them.

![The workflow in n8n: rules, sorting, reply, fact check and repair](docs/workflow.png)

## Try it

You need n8n and an AI model: an account with OpenAI or Claude, or a model on your own computer.

1. Create a workflow in n8n, choose **Import from file** and pick [`workflows/support-inbox.json`](workflows/support-inbox.json).
2. Open **Your AI model** and choose your account.
3. Click **Execute workflow**. Eight invented emails run through.
4. Open the last node, **Open me: sorted inbox**.

## Choose your AI model

One node, **Your AI model**, serves every AI step in the workflow. It is set to OpenAI, and you can switch it:

1. Right-click **Your AI model** and choose **Replace**.
2. Pick **Anthropic Chat Model** for Claude, **Google Gemini Chat Model** for Gemini or **Ollama Chat Model** for a model on your own computer.
3. Add your key and choose a model. The connections stay as they are.

**Improve help pages** has the same node, so switch it there too. I ran the tests with a model on my own PC, so the AI did not send any email outside it.

## The four workflows

| Workflow | What it does |
|---|---|
| [Support inbox](workflows/support-inbox.json) | Sorts an email, writes the reply and checks it against your help pages |
| [Chatwoot inbox](workflows/chatwoot-inbox.json) | Puts the reply into Chatwoot and sends it after "ok" |
| [Improve help pages](workflows/improve-help-pages.json) | Every Monday, finds the help pages behind the corrected replies |
| [Weekly numbers](workflows/weekly-numbers.json) | Every Monday, shows how the team and the AI did |

The setup steps are on the yellow notes in each workflow. The two Monday workflows start when you activate **Every Monday**. Chatwoot has what the template needs: private notes for the "ok", labels for topics and a priority on each conversation. Another helpdesk can send emails to the webhook of **Support inbox** and gets the topic, the urgency and the reply back.

Your shop is set up in the node **Your shop**, with its name, topics, languages and help pages. **Improve help pages** has the same node, so paste the same text there.

The rules and the approval step have their own automatic tests: `node src/test.mjs`.

---

The shop, the customers and the emails are invented. I built this with an AI coding assistant and tested it with n8n 2.47.5 and Chatwoot 4.20.3. MIT license.
