import {defineField, defineType} from 'sanity'

export const host = defineType({
  name: 'host',
  title: 'Host',
  type: 'document',
  fields: [
    defineField({name: 'name', type: 'string', validation: (r) => r.required()}),
    defineField({name: 'photo', type: 'image', options: {hotspot: true}, fields: [
      defineField({name: 'alt', type: 'string', title: 'Alt text', validation: (r) => r.required()}),
    ]}),
    defineField({name: 'superhost', type: 'boolean', initialValue: false}),
    defineField({
      name: 'responseRate',
      title: 'Response rate (%)',
      type: 'number',
      // Optional: a host created from the app has no response history yet, and nothing is invented for it.
      validation: (r) => r.integer().min(0).max(100),
    }),
    defineField({
      name: 'responseTime',
      type: 'string',
      options: {
        list: [
          {title: 'Within an hour', value: 'within-an-hour'},
          {title: 'Within a few hours', value: 'within-a-few-hours'},
          {title: 'Within a day', value: 'within-a-day'},
        ],
      },
    }),
    defineField({name: 'hostingSince', title: 'Hosting since (year)', type: 'number', validation: (r) => r.integer().min(2008)}),
    defineField({name: 'languages', type: 'array', of: [{type: 'string'}], options: {layout: 'tags'}}),
    defineField({name: 'bio', type: 'text', rows: 3}),
    defineField({
      name: 'clerkOrgId',
      title: 'Clerk organization id',
      description:
        'Links this host to the Clerk organization (org_...) whose members manage its stays. Paste the id from the Clerk dashboard, or set it with scripts/link-host-org.mjs. The dataset is public, so this id is readable; access is decided by the signed-in session, not by knowing it.',
      type: 'string',
      validation: (r) => r.regex(/^org_[A-Za-z0-9]+$/, {name: 'Clerk organization id'}),
    }),
  ],
  preview: {select: {title: 'name', subtitle: 'responseTime', media: 'photo'}},
})
