export const navItems = [
  { label: 'Platform', href: '#features' },
  { label: 'Care Map', href: '#coverage-map' },
  { label: 'Insight Bricks', href: '#ai-assistant' },
  { label: 'Workflow', href: '#testimonials' },
]

export const metrics: { label: string; value: string; tone: 'sky' | 'teal' | 'amber' }[] = [
  { label: 'Facilities Synced', value: '958', tone: 'teal' },
  { label: 'Medical Deserts', value: '26', tone: 'amber' },
  { label: 'Mapped Regions', value: '40', tone: 'sky' },
]

export const trustMetrics = [
  { value: 'Lakehouse', label: 'Databricks-backed intelligence layer' },
  { value: 'IDP + RAG', label: 'structured and unstructured evidence flow' },
  { value: 'Governed', label: 'admin approval before new data lands' },
]

export const problems = [
  {
    title: 'Evidence is scattered',
    body: 'CSV facility lists, source documents, claim snippets, and regional boundaries usually live in disconnected tools.',
  },
  {
    title: 'Scores need trust',
    body: 'A readiness score is not enough. Teams need to know why a facility is flagged and which evidence supports it.',
  },
  {
    title: 'Uploads need governance',
    body: 'New NGO data should not flow straight into analytics. It needs quality review, approval, and pipeline routing.',
  },
]

export const features = [
  {
    title: 'Pulsly Agent',
    body: 'Reviews CSVs and raw documents, checks pipeline readiness, and queues files for admin approval instead of blindly ingesting them.',
    icon: 'P',
  },
  {
    title: 'Insight Bricks',
    body: 'Answers natural-language questions with RAG, SQL-backed summaries, cited sources, and response-specific clinical context.',
    icon: 'IB',
  },
  {
    title: 'Lakehouse Readiness Network',
    body: 'Unifies bronze, silver, gold, vector search, IDP extraction, claim verification, and map-ready facility intelligence.',
    icon: 'DB',
    primary: true,
  },
  {
    title: 'Genie Admin Mode',
    body: 'Gives admins a native Databricks Genie surface for governed warehouse exploration when they need to go beyond the app layer.',
    icon: 'G',
  },
]

export const testimonials = [
  {
    name: 'Pulsly',
    role: 'Upload and approval co-pilot',
    quote:
      'Validates whether a file belongs in the CSV ETL path or the Databricks IDP document path, then requires explicit approval before processing.',
  },
  {
    name: 'Insight Bricks',
    role: 'Evidence-backed analytical copilot',
    quote:
      'Turns readiness, verification, vector search, and SQL evidence into response-specific answers with citations and a clinical context panel.',
  },
  {
    name: 'Databricks Genie',
    role: 'Native admin exploration mode',
    quote:
      'Lets administrators explore the underlying lakehouse directly while the public user experience remains governed and branded.',
  },
]

export const chatSources = [
  'Verified claim ledger',
  'Gold facility readiness table',
  'Vector indexed IDP source documents',
]
