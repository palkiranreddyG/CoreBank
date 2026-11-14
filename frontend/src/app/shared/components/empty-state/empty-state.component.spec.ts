import { TestBed, ComponentFixture } from '@angular/core/testing';
import { EmptyStateComponent } from './empty-state.component';

describe('EmptyStateComponent', () => {
  let fixture: ComponentFixture<EmptyStateComponent>;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [EmptyStateComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(EmptyStateComponent);
    fixture.componentRef.setInput('title', 'Nothing here yet');
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('should display the title', () => {
    expect(el.textContent).toContain('Nothing here yet');
  });

  it('should show description when provided', () => {
    fixture.componentRef.setInput('description', 'Add something to get started.');
    fixture.detectChanges();
    expect(el.textContent).toContain('Add something to get started.');
  });

  it('should not show action button by default', () => {
    expect(el.querySelector('button')).toBeNull();
  });

  it('should show action button when actionLabel is provided', () => {
    fixture.componentRef.setInput('actionLabel', 'Add item');
    fixture.detectChanges();
    expect(el.querySelector('button')?.textContent?.trim()).toContain('Add item');
  });

  it('should have role="status"', () => {
    expect(el.querySelector('[role="status"]')).toBeTruthy();
  });
});

