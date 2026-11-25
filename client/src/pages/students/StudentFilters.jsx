import React from 'react';

// Every filter starts as '' (= "All"). The names match the GET /api/students query parameters.
export const EMPTY_FILTERS = Object.freeze({
  studentType: '',
  advisor: '',
  major: '',
  semester: '',
  academicStanding: '',
  workflowStatus: '',
  blockingStep: '',
  accountStatus: ''
});

function FilterSelect({ label, name, value, onChange, allLabel, children }) {
  return (
    // A pill chip; it lights up (is-active) while a value other than "All" is chosen.
    <label className={value !== '' ? 'directory-filter is-active' : 'directory-filter'}>
      <span>{label}</span>
      <select value={value} onChange={(event) => onChange(name, event.target.value)}>
        <option value="">{allLabel}</option>
        {children}
      </select>
    </label>
  );
}

// Req 8: the filter dropdowns and the "Clear filters" button. All filters work together
// with each other and with the search box.
function StudentFilters({ options, values, onChange, onClear, canClear }) {
  const { none } = options;

  return (
    <div className="directory-filters">
      <FilterSelect label="Student type" name="studentType" value={values.studentType} onChange={onChange} allLabel="All types">
        {options.studentTypes.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
      </FilterSelect>

      <FilterSelect label="Assigned Advisor" name="advisor" value={values.advisor} onChange={onChange} allLabel="All advisors">
        <option value={none}>No Advisor assigned</option>
        {options.advisors.map((advisor) => <option key={advisor.id} value={advisor.id}>{advisor.fullName}</option>)}
      </FilterSelect>

      <FilterSelect label="Major" name="major" value={values.major} onChange={onChange} allLabel="All majors">
        {options.majors.map((major) => <option key={major} value={major}>{major}</option>)}
      </FilterSelect>

      <FilterSelect label="Current semester" name="semester" value={values.semester} onChange={onChange} allLabel="All semesters">
        {options.semesters.map((semester) => <option key={semester} value={semester}>Semester {semester}</option>)}
      </FilterSelect>

      <FilterSelect label="Academic standing" name="academicStanding" value={values.academicStanding} onChange={onChange} allLabel="All standings">
        {options.academicStandings.map((standing) => <option key={standing} value={standing}>{standing}</option>)}
      </FilterSelect>

      <FilterSelect label="Workflow status" name="workflowStatus" value={values.workflowStatus} onChange={onChange} allLabel="All statuses">
        {options.workflowStatuses.map((status) => <option key={status} value={status}>{status}</option>)}
        <option value={none}>No status (—)</option>
      </FilterSelect>

      <FilterSelect label="Blocking step" name="blockingStep" value={values.blockingStep} onChange={onChange} allLabel="All blocking steps">
        {options.blockingSteps.map((step) => <option key={step} value={step}>{step}</option>)}
        <option value={none}>Nothing blocking (—)</option>
      </FilterSelect>

      <FilterSelect label="Account status" name="accountStatus" value={values.accountStatus} onChange={onChange} allLabel="All accounts">
        {options.accountStatuses.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}
      </FilterSelect>

      <div className="directory-filter-actions">
        <button type="button" className="secondary-button directory-clear-button" onClick={onClear} disabled={!canClear}>
          Clear filters
        </button>
      </div>
    </div>
  );
}

export default StudentFilters;
