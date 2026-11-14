import { TestBed, ComponentFixture } from '@angular/core/testing';
import { LoadingSkeletonComponent } from './loading-skeleton.component';

describe('LoadingSkeletonComponent', () => {
  let fixture: ComponentFixture<LoadingSkeletonComponent>;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [LoadingSkeletonComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(LoadingSkeletonComponent);
    fixture.detectChanges();
    el = fixture.nativeElement;
  });

  it('should render default 3 rows', () => {
    const rows = el.querySelectorAll('.skeleton-row');
    expect(rows.length).toBe(3);
  });

  it('should render custom row count', () => {
    fixture.componentRef.setInput('rows', 5);
    fixture.detectChanges();
    const rows = el.querySelectorAll('.skeleton-row');
    expect(rows.length).toBe(5);
  });

  it('should render card type', () => {
    fixture.componentRef.setInput('type', 'card');
    fixture.detectChanges();
    expect(el.querySelector('.skeleton--card')).toBeTruthy();
  });

  it('should render table type lines', () => {
    fixture.componentRef.setInput('type', 'table');
    fixture.detectChanges();
    expect(el.querySelector('.skeleton--long')).toBeTruthy();
    expect(el.querySelector('.skeleton--medium')).toBeTruthy();
    expect(el.querySelector('.skeleton--short')).toBeTruthy();
  });

  it('should have aria-busy="true"', () => {
    const wrap = el.querySelector('[aria-busy="true"]');
    expect(wrap).toBeTruthy();
  });
});

