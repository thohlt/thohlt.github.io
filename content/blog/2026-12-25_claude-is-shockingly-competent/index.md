+++
title = "Claude is shockingly competent"
description = "Sharing my experiences of all the things you can do with Claude and how well it can solve any task you throw at it if you provide good instructions."
authors = ["Thilo Hohlt"]
date = 2026-12-25
+++

## Introduction

Over the past couple of months, I have extensively used [Claude](https://claude.com) through the [desktop app](https://claude.com/download) on my ThinkPad, the mobile app on my Pixel phone, the [Chrome browser extension](https://claude.com/chrome), and the [command-line interface](https://code.claude.com/docs/en/overview). In this post, I will share what I have learned and demonstrate the capabilities of this tool. I am not affiliated with Anthropic, this is just my own experience.

## What is all the fuss about?

For those not deeply involved in artificial intelligence and its tools, it is important to understand how far we have come in this area. When [ChatGPT](https://openai.com/index/chatgpt/) was first released to the public at the end of 2022, it was just a simple chatbot, which was fascinating in itself. The only limits now are your imagination and the number of available tokens or your budget. For example, with a cutting-edge model like [Claude Opus 5.6](https://www.anthropic.com/news/claude-opus-5-6), I can build a complete native desktop app with Rust, proper tests, and modern coding best practices in just a couple of hours. A couple of years ago, this would have taken weeks, if not months. And that is just one example of what these models are capable of.

## Writing good instructions

How good the result is depends mostly on what you give Claude to work with. This does not give it a lot:

> *Make my website faster.*

This does:

> *<mark style="background: rgb(50 130 230 / 30%)">My website is built with Zola and the photo gallery loads slowly on mobile.</mark> Find out why and fix it, <mark style="background: rgb(240 100 40 / 30%)">but do not reduce the visible image quality or add any JavaScript.</mark> <mark style="background: rgb(50 170 60 / 30%)">You are done when the Lighthouse performance score is above 95 on mobile.</mark> <mark style="background: rgb(150 90 230 / 30%)">The blog pages already load instantly, so use them as a reference.</mark>*

There is no magic wording behind it. The second one simply contains everything a colleague who has never seen the project would need to know as well:

- <mark style="background: rgb(50 130 230 / 30%)">**Context:**</mark> what you are working on and why you want it
- <mark style="background: rgb(240 100 40 / 30%)">**Constraints:**</mark> what must not change or happen
- <mark style="background: rgb(50 170 60 / 30%)">**Goal:**</mark> how to tell that it is done, ideally something Claude can check itself
- <mark style="background: rgb(150 90 230 / 30%)">**Examples:**</mark> a file, a screenshot or a text that shows what you have in mind

If you do not know all of that yet, tell Claude to ask you questions first. And if the result is not what you wanted, say what exactly is wrong instead of just trying again.

## Use cases

I think providing a few examples of how I use Claude might give others good ideas on how they could effectively utilize it, so here are some of them:

### Writing code

Initially, I created most of this website myself using the [Astro](https://astro.build) web framework. At some point though I realized that this whole framework is not necessary for my use case of having a rather simple site with just a couple of static pages, so I switched to the [Zola](https://www.getzola.org) static site generator. The layout, design and page ideas come from me, but nowadays instead of writing the actual code myself, I find it easier and more efficient to give good context and prompts and let Claude handle the rest:

{{<image path="blog/2026-12-25_claude-is-shockingly-competent/example-claude-thread-website.png" alt="Claude thread for this website with my request to center the mobile logo and enlarge the lightbox images, a completed list of five subtasks and the resulting pull request 8"/>}}

As you can see, Claude automatically created a thread for the changes I wanted made. Threads are part of the [Projects](https://code.claude.com/docs/en/claude-projects) feature: you write in one main conversation and Claude starts a separate session, usually in the cloud, for each task. It analyzed the prompt and split it into different subtasks. Once all the tasks were finished, it [opened a pull request](https://github.com/thohlt/thohlt.github.io/pull/8) for my GitHub repository, which I can then review and merge or request further changes to.

### Building artifacts

[Artifacts](https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them) are things Claude builds for you that live next to the chat, such as documents, spreadsheets, dashboards or small web apps. Here are three that I use myself, translated from German and filled with dummy data for this post.

The first one is a [Sheets](https://support.claude.com/en/articles/18324300) artifact, a spreadsheet with my running costs as a student. Each expense has a category, an amount and a payment interval, from which the monthly cost and its share of the total are calculated. Expenses can also be paused, so they no longer count towards the total:

{{<image path="blog/2026-12-25_claude-is-shockingly-competent/example-claude-sheet-running-costs.png" alt="Spreadsheet of running costs with dummy data, listing expenses such as castle rent and pizza with category, amount, interval, monthly cost and share of the total"/>}}

The second one is a [Data](https://support.claude.com/en/articles/17454700-get-started-with-claude-data) artifact, a dashboard that is computed automatically from the spreadsheet above. If I change an amount or pause an expense there, the dashboard picks it up, so I never enter anything twice. It compares monthly expenses with income, shows the shortfall over 12 months and breaks down where the money goes:

{{<image path="blog/2026-12-25_claude-is-shockingly-competent/example-claude-dashboard-running-costs.png" alt="Dashboard with dummy data showing a shortfall of €16,962.00 over 12 months, monthly expenses of €3,635.72, income of €2,222.22 and a bar chart of expenses by category, led by housing"/>}}

The last one is a custom web app that Claude wrote from scratch, a small to-do list where I can add tasks with a priority and an optional note, search them and check them off:

{{<image path="blog/2026-12-25_claude-is-shockingly-competent/example-claude-todo-app.png" alt="To-do app with 42 open tasks, links to high, medium, low and completed tasks, a form for adding a new task and a search field"/>}}

### Short favors

Not everything has to be a big project. Most of the time I just need a quick answer that would otherwise take me a couple of searches and forum threads, for example:

> *I would like to merge multiple PDFs on Arch Linux. Which package is suitable nowadays and how do I use it?*

Claude suggests [qpdf](https://archlinux.org/packages/extra/x86_64/qpdf/) and gives me the commands:

```sh
sudo pacman -S qpdf

qpdf --empty --pages first.pdf second.pdf -- merged.pdf
```

Some other technical ones:

- "Which process is blocking port 8080 and how do I stop it?"
- "Write a regex that matches ISO dates, but not timestamps."
- "I committed to main by accident. How do I move the commit to a new branch?"

With the desktop app, Claude does not have to stop at the answer. If I grant the necessary permissions, it can access files and run commands on my computer, so it can find the process blocking port 8080 and stop it for me.

And some that have nothing to do with tech:

- "I have eggs, rice, spinach and half a block of feta. What can I cook in 20 minutes?"
- "Here is a photo of my washing machine. Which program do I use for a wool sweater?"
- "Here is a letter from my insurance with my personal details removed. Summarize it and tell me if I have to do anything."

### Research for in-depth web searches

When a quick answer is not enough, [Research](https://support.claude.com/en/articles/11088861-use-research-on-claude) runs many searches that build on each other and returns a report with sources. Legal questions are a good example, such as whether a clause in a contract is actually valid. They are often complicated, the exact wording matters and a single source is rarely enough, so you want to compare the law, court rulings and consumer advice:

> *Here is my rental contract. Check which clauses might not be valid, link the source for each one and tell me where the sources disagree or you are unsure.*

Having all the sources in one place makes it much easier to validate the result.

### Studying

Having a permanently available teacher who is always ready to answer your questions and does not judge you, no matter how silly the question might seem, is really helpful for learning new topics. If an explanation does not click, you can ask for a simpler one, another example or a comparison to something you already know.

You can also upload your lecture slides or your own solutions, even as a photo of your handwritten notes, and have them checked:

> *Here are the exercise sheet and my solutions. Tell me which ones are wrong and where exactly I made the mistake, but do not show me the correct solution yet.*

The last part is important, because you learn a lot more by fixing the mistake yourself. Before an exam, you can also let Claude quiz you on the slides and go through the topics you struggled with again.

### Simulations with Claude Science

[Claude Science](https://claude.com/docs/claude-science-in-claude/overview) is a plugin that is mainly made for research, but it is just as useful for everyday problems that come down to physics. I already have a high-quality height-adjustable desk from a B2B company, but at my personal standing height there is still a slight wobble, which I wanted to reduce to the absolute minimum:

> *My height-adjustable desk is solid, but wobbles slightly at my standing height. Simulate where that comes from, compare simple ways to reduce it to the absolute minimum and show me what the best one would look like.*

Claude simulated the desk and tested different ideas. The result was two brackets on the wall that support the tabletop at the back edge. It then built the whole setup as a [3D Builds](https://support.claude.com/en/articles/19151300) artifact, including my monitor, microphone arm and PC:

{{<image path="blog/2026-12-25_claude-is-shockingly-competent/example-claude-science-desk.png" alt="3D model of a height-adjustable desk at standing height with a monitor, microphone arm, keyboard, mouse and PC, held at the back edge by two metal brackets on the wall"/>}}

You can rotate the model and zoom in on every detail, such as how the bracket meets the tabletop:

{{<image path="blog/2026-12-25_claude-is-shockingly-competent/example-claude-science-desk-bracket.png" alt="Close-up of the 3D model showing one wall bracket above the tabletop, with a bolt and a rubber foot at the back edge of the desk"/>}}

I have built it in the meantime, and it has noticeably reduced the wobble.

### Other features

I could probably add a lot more examples, but I think you get the idea. Here are some other features I have not mentioned yet:

- [Connectors](https://support.claude.com/en/articles/11176164): connect apps such as your email, calendar or cloud storage
- [Skills](https://claude.com/docs/skills) and [plugins](https://claude.com/docs/plugins/overview): reusable instructions for recurring tasks, also bundled with connectors
- [Memory](https://support.claude.com/en/articles/11817273): remembers your preferences and searches your past chats
- [Scheduled tasks](https://claude.com/docs/cowork/scheduled-tasks): let Claude do something regularly, like a morning briefing
- [Remote Control](https://code.claude.com/docs/en/remote-control): continue a Claude Code session on your computer from your phone
- [Claude in Chrome](https://claude.com/chrome): let Claude click through websites and fill in forms
- [Computer use](https://support.claude.com/en/articles/14128542): let Claude operate the apps on your computer, only on macOS and Windows
- [Voice mode](https://support.claude.com/en/articles/11101966-use-voice-mode): talk to Claude instead of typing
- [File creation](https://support.claude.com/en/articles/12111783): create and edit Word, Excel, PowerPoint and PDF files
- [Claude for Microsoft 365](https://claude.com/docs/office-agents/overview): use Claude directly in Word, Excel, PowerPoint and Outlook
- [Docs](https://support.claude.com/en/articles/16923645), [Design](https://support.claude.com/en/articles/14604416) and [Whiteboards](https://support.claude.com/en/articles/18324319): more artifact types for writing, mockups and brainstorming
- [Claude Tag](https://claude.com/docs/claude-tag/overview): work with Claude as a team in Slack

And so on and so forth. If you want to see everything for yourself, have a look at the [help center](https://support.claude.com/en/collections/18031719-features-and-capabilities) and the [changelog](https://claude.com/changelog), as new features are added all the time.

If you want to learn how to use all of this properly, I can highly recommend the [Claude Academy](https://academy.claude.com). It offers free courses that come directly from Anthropic, and I found them to be fantastic.

## Responsibility and privacy

As useful as all of this is, there are two things you should be aware of.

### Verifying the output

From what I have noticed, the current models barely make any mistakes anymore, as long as you provide good instructions. That makes it tempting to stop checking, but when they do get something wrong, they sound just as confident as always. Ideally, you are comfortable in the domain you use it in and can actually understand and verify the output, so that in the end you stay the power user. The more depends on the result, the more you should check it, be it by reading the sources, testing it yourself or asking a professional. Whatever you do with the output is your responsibility, not that of the model.

The same goes for permissions. Only grant what is needed for the task, and take a proper look before you approve something that cannot be undone.

### What you expose about yourself

With my finances, contracts and other private things I share with it, Claude knows quite a lot about me. That might seem odd coming from someone who also writes about privacy, but it is a tradeoff I make consciously. How much you want to share is your choice, and a few things help:

- Turn off model training in the [privacy settings](https://claude.ai/settings/data-privacy-controls) if you do not want your chats to be used for it
- Use [incognito chats](https://support.claude.com/en/articles/12260368) for things that should not end up in your history or memory
- Remove names, addresses and account numbers, as they are rarely needed for a good answer
- Never paste passwords or API keys
- Only connect the apps and folders you really need
- Do not share data of other people or your employer without permission

Even then, your data is still processed on the servers of a company. If you are not comfortable with that, a local model might be the better choice for you. The tradeoff is that it is not nearly as powerful as the state-of-the-art ones, and running a really good model locally can become very expensive, at least nowadays. This might change in the future.

## Conclusion

I love what we can do with AI. In November, a mathematician at Anthropic used Claude to [prove the Riemann hypothesis](https://spectrum.ieee.org/riemann-ai-proof), one of the most famous problems in mathematics, which had been open since 1859. If AI can help with problems like that, I am optimistic that it can also help us get further in fields such as medicine or energy. And as you have seen, it is just as useful for a slightly wobbly desk.

The same proof also shows why we still need people and proper tools. It took someone who knows the field to work on it with Claude, and the result was 17 million lines of code that nobody fully understands yet. It is trusted because [Lean](https://leanprover-community.github.io/blog/posts/riemann-hypothesis/), a tool that checks mathematical proofs step by step, confirmed it. I think the same applies to everyday work: you need domain knowledge to give good instructions, and things like tests, compilers and linters to check that the output does what it should.

At the same time, some of this worries me. The models everyone can use are already better than I am at a lot of tasks, and there are even stronger ones that are not public. The proof was made with an internal version of Claude, and [Claude Mythos](https://www.anthropic.com/claude/mythos) is only available to vetted organizations. Losing control of such systems still sounds like something from a movie, but I think it is worth taking seriously. According to the [International AI Safety Report](https://arxiv.org/abs/2602.21012), current systems are not capable of that, but they are getting better in the relevant areas, and some can already tell when they are being tested.

That is why I think we need sensible rules, ideally before something goes wrong. I do not know what the perfect ones look like, and it is certainly not easy to find a balance between safety and progress. The EU AI Act is a start, and in Germany the [Bundesnetzagentur](https://www.bundesnetzagentur.de/1112336) has been responsible for enforcing it since July. The rules for high-risk systems were [postponed to the end of 2027](https://www.europarl.europa.eu/legislative-train/package-digital-package/file-digital-omnibus-on-ai), so it remains to be seen how well this works in practice.

Then there are the jobs. Some tasks will probably need fewer people, which reminds me of the Industrial Revolution. Machines replaced a lot of workers back then, and in the long run most people were better off, but it took a while: in Britain, [wages barely rose for decades](https://en.wikipedia.org/wiki/Engels%27_pause) while the economy kept growing. For Germany, the Institute for Employment Research [does not see a general loss of jobs so far](https://www.iab-forum.de/ki-als-jobkiller-fuer-berufseinsteiger-entwarnung-mit-vorbehalt), only a small but growing negative trend for young people in the affected occupations. Nobody knows if it will play out the same way this time, but either way we should support those who are affected.

All in all, I am excited about what is possible and curious where this is going, as long as we handle it responsibly. The best thing you can do is to try it yourself, learn how it works and make sure you understand what it is doing for you.